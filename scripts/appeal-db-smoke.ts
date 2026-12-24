import assert from "node:assert/strict";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaSyntheticAppealRepository } from "../src/modules/appeals/infrastructure/prisma-synthetic-appeal.repository.js";
import {
  assignIndependentSyntheticReviewer,
  recordSyntheticOwnerReceipt,
  resolveSyntheticAppeal,
  submitSyntheticAppeal,
} from "../src/modules/appeals/domain/synthetic-appeal.js";
import { SyntheticAppealConflictError } from "../src/modules/appeals/application/synthetic-appeal.repository.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

const connectionString = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 5_000,
    options: "-c timezone=UTC",
    max: 3,
  }),
});
const repository = new PrismaSyntheticAppealRepository(prisma as never);
const token = crypto.randomUUID().replaceAll("-", "");
const principal = {
  actorRef: `synthetic:actor:appellant-${token}`,
  role: "SYNTHETIC_APPELLANT" as const,
};
const coordinator = {
  actorRef: `synthetic:actor:coordinator-${token}`,
  role: "SYNTHETIC_APPEAL_COORDINATOR" as const,
};
const reviewer = {
  actorRef: `synthetic:actor:reviewer-${token}`,
  role: "SYNTHETIC_APPEAL_REVIEWER" as const,
};
const owner = {
  actorRef: `synthetic:actor:owner-${token}`,
  role: "SYNTHETIC_SOURCE_OWNER" as const,
};
const input = {
  contractVersion: "1.0" as const,
  appealId: `synthetic:appeal:db-${token}`,
  decisionId: `synthetic:decision:db-${token}`,
  requestRef: `synthetic:appeal-request:db-${token}`,
  appellantRef: principal.actorRef,
  originalReviewerRef: `synthetic:actor:original-${token}`,
};
const concurrentInput = {
  ...input,
  appealId: `synthetic:appeal:race-${token}`,
  decisionId: `synthetic:decision:race-${token}`,
  requestRef: `synthetic:appeal-request:race-${token}`,
};
try {
  await prisma.$connect();
  const submitted = submitSyntheticAppeal(input, principal);
  assert.equal((await repository.create(submitted)).revision, 1);
  const assigned = assignIndependentSyntheticReviewer(
    submitted,
    reviewer.actorRef,
    coordinator,
  );
  assert.equal(
    (await repository.append(input.appealId, 1, assigned)).revision,
    2,
  );
  const resolved = resolveSyntheticAppeal(assigned, "MODIFIED", reviewer);
  assert.equal(resolved.correctiveRequest?.status, "PENDING");
  const receipt = {
    contractVersion: "1.0" as const,
    requestRef: resolved.correctiveRequest!.requestRef,
    receiptRef: `synthetic:receipt:db-${token}`,
    outcome: "ACKNOWLEDGED" as const,
  };
  assert.throws(
    () => recordSyntheticOwnerReceipt(assigned, receipt, owner),
    /does not match a pending request/i,
  );
  assert.throws(
    () =>
      recordSyntheticOwnerReceipt(
        resolved,
        { ...receipt, requestRef: `synthetic:correction:mismatch-${token}` },
        owner,
      ),
    /does not match a pending request/i,
  );
  assert.equal(
    (await repository.append(input.appealId, 2, resolved)).revision,
    3,
  );
  const acknowledged = recordSyntheticOwnerReceipt(resolved, receipt, owner);
  assert.equal(
    (await repository.append(input.appealId, 3, acknowledged)).revision,
    4,
  );
  await assert.rejects(
    repository.append(input.appealId, 1, assigned),
    SyntheticAppealConflictError,
  );
  await prisma.$disconnect();
  await prisma.$connect();
  const recovered = await repository.get(input.appealId);
  assert.equal(recovered?.revision, 4);
  assert.equal(recovered?.appeal.correctiveRequest?.status, "ACKNOWLEDGED");
  assert.equal(recovered?.appeal.audit.length, 5);
  const duplicateReceipt = recordSyntheticOwnerReceipt(
    recovered!.appeal,
    receipt,
    owner,
  );
  assert.deepEqual(duplicateReceipt, recovered!.appeal);
  assert.equal(
    (await repository.get(input.appealId))?.revision,
    recovered!.revision,
  );
  const auditRows = await prisma.syntheticAppealAuditEvent.findMany({
    where: { appeal: { appealId: input.appealId } },
    orderBy: { sequence: "asc" },
  });
  assert.deepEqual(
    auditRows.map((row) => row.sequence),
    [1, 2, 3, 4, 5],
  );
  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_appeal_audit_event SET outcome = 'TAMPERED' WHERE appeal_id = (SELECT id FROM synthetic_appeal_ledger WHERE appeal_id = ${input.appealId})`,
    /append-only/i,
  );

  const concurrentSubmitted = submitSyntheticAppeal(concurrentInput, principal);
  await repository.create(concurrentSubmitted);
  const concurrentAssigned = assignIndependentSyntheticReviewer(
    concurrentSubmitted,
    reviewer.actorRef,
    coordinator,
  );
  const races = await Promise.allSettled([
    repository.append(concurrentInput.appealId, 1, concurrentAssigned),
    repository.append(concurrentInput.appealId, 1, concurrentAssigned),
  ]);
  assert.equal(races.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(races.filter((item) => item.status === "rejected").length, 1);
  assert.equal(
    (await repository.get(concurrentInput.appealId))?.appeal.audit.length,
    2,
  );
  console.log(
    "Synthetic appeal DB smoke passed: persisted submission, independent assignment, resolved correction/owner receipt, optimistic concurrency, append-only audit, stale revision rejection and reconnect recovery.",
  );
} finally {
  await prisma.$disconnect();
}
