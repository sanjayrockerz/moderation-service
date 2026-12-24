import assert from "node:assert/strict";
import "dotenv/config";
import { createHash, randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { syntheticContextResultSchema } from "../src/modules/context/application/synthetic-context-access.js";
import { PrismaSyntheticDecisionRepository } from "../src/modules/decisioning/infrastructure/prisma-synthetic-decision.repository.js";
import { syntheticDecisionResultSchema } from "../src/modules/decisioning/domain/contracts.js";
import type { RecordSyntheticDecisionInput } from "../src/modules/decisioning/application/decision.repository.js";
import type { PrismaService } from "../src/infrastructure/database/prisma.service.js";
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
const repository = new PrismaSyntheticDecisionRepository(
  prisma as unknown as PrismaService,
);
const token = randomUUID();
const callerRef = `synthetic:actor:db-${token}`;
const subjectRef = `synthetic:subject:db-${token}`;
const sourceRef = `synthetic:source:db-${token}`;

function input(
  options: {
    key?: string;
    fingerprint?: string;
    version?: number;
    supersedes?: string;
  } = {},
): RecordSyntheticDecisionInput {
  const requestRef = `synthetic:request:db-${token}-${options.version ?? 1}`;
  const revision = "synthetic:revision:1";
  const decision = syntheticDecisionResultSchema.parse({
    recordType: "DECISION",
    decisionId: `synthetic:decision:db-${token}-${options.version ?? 1}`,
    requestRef,
    outcome: "ASSESSMENT_UNAVAILABLE",
    subject: {
      sourceSystem: "synthetic-test",
      kind: "COLLECTIVE_ENTITY",
      localId: subjectRef,
      revision,
    },
    source: {
      sourceSystem: "synthetic-test",
      recordType: "synthetic:report:v1",
      localId: sourceRef,
      revision,
    },
    assessmentId: `synthetic:assessment:db-${token}-${options.version ?? 1}`,
    policyBinding: {
      policyId: `synthetic:policy:db-${token}`,
      policyKey: `synthetic.test.db.${token}`,
      version: 1,
    },
    policyBindings: [
      {
        policyId: `synthetic:policy:db-${token}`,
        policyKey: `synthetic.test.db.${token}`,
        version: 1,
      },
    ],
    policyEvaluation: { outcome: "NOT_EVALUATED", rules: [] },
    evidenceIntegrity: {
      status: "NOT_ASSESSED",
      evidenceKeys: [],
      reasons: [],
      scope: "REFERENCE_INTEGRITY_ONLY",
    },
    provenance: {
      requestRef,
      subjectRevision: revision,
      sourceRevision: revision,
      assessmentId: `synthetic:assessment:db-${token}-${options.version ?? 1}`,
      policyId: `synthetic:policy:db-${token}`,
      policyVersion: 1,
      policySnapshotFingerprint: `synthetic:policy-snapshot:db-${token}`,
      authorityScopeRef: `synthetic:authority:db-${token}`,
      contextStatus: "AVAILABLE",
    },
    assessment: {
      status: "UNAVAILABLE",
      providerRef: "synthetic:provider:unavailable",
      providerVersion: "0.0.0",
      ruleVersion: "synthetic:rules:unavailable:v1",
      provenance: {
        subjectRevision: revision,
        sourceRef,
        sourceRevision: revision,
        contextRefs: [],
      },
      completeness: "UNAVAILABLE",
      uncertainty: "PRESENT",
    },
    trace: [{ step: "INPUT_VALIDATED", result: "VALID" }],
    syntheticOnly: true,
  });
  const context = syntheticContextResultSchema.parse({
    contractVersion: "1.0",
    requestRef: `synthetic:context:db-${token}`,
    purpose: "SYNTHETIC_CASE_REVIEW",
    status: "AVAILABLE",
    sourceSystem: "synthetic-test",
    revision,
    fields: { subjectRef, sourceRef, revision },
    audit: {
      callerRef,
      requestedFields: ["subjectRef", "sourceRef", "revision"],
      result: "AVAILABLE",
    },
    syntheticOnly: true,
  });
  return {
    callerRef,
    idempotencyKey:
      options.key ?? `synthetic:idem:db-${token}-${options.version ?? 1}`,
    requestFingerprint:
      options.fingerprint ??
      createHash("sha256").update(requestRef).digest("hex"),
    decision,
    context,
    ...(options.supersedes ? { supersedesDecisionId: options.supersedes } : {}),
  };
}

try {
  await prisma.$connect();
  const originalInput = input();
  const [first, concurrent] = await Promise.all([
    repository.record(originalInput),
    repository.record(originalInput),
  ]);
  assert.equal(first.decision.decisionId, concurrent.decision.decisionId);
  assert.equal(
    [first, concurrent].filter((result) => !result.replayed).length,
    1,
  );
  assert.equal(first.assessment.recordType, "ASSESSMENT");
  await assert.rejects(
    repository.record({ ...originalInput, requestFingerprint: "f".repeat(64) }),
    /idempotency key was already used/i,
  );
  const forgedContextInput = input({ version: 4 });
  await assert.rejects(
    repository.record({
      ...forgedContextInput,
      context: {
        ...forgedContextInput.context,
        audit: {
          ...forgedContextInput.context.audit,
          callerRef: "synthetic:actor:forged-context-caller",
        },
      },
    }),
    /context principal does not match caller/i,
  );

  const correctionInput = input({
    version: 2,
    supersedes: first.decision.decisionId,
  });
  const correction = await repository.record(correctionInput);
  assert.equal(
    correction.decision.supersedesDecisionId,
    first.decision.decisionId,
  );
  assert.equal(correction.decision.sourceRevision, "synthetic:revision:1");
  await assert.rejects(
    repository.record(
      input({ version: 3, supersedes: "synthetic:decision:foreign" }),
    ),
    /must link to a prior decision/i,
  );

  let history = await repository.history({ callerRef, subjectRef });
  assert.equal(history.decisions.length, 2);
  assert.ok(
    history.auditEvents.some(
      (event) => event.eventType === "IDEMPOTENCY_CONFLICT",
    ),
  );
  assert.ok(
    history.auditEvents.some(
      (event) => event.eventType === "DECISION_SUPERSEDED",
    ),
  );
  assert.equal(JSON.stringify(history).includes("report body"), false);
  assert.deepEqual(
    history.auditEvents.map((event) => event.sequence),
    history.auditEvents.map((_, index) => index + 1),
  );

  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_decision_record SET outcome = 'NO_MATCH' WHERE decision_id = ${first.decision.decisionId}`,
    /immutable/i,
  );
  await prisma.$disconnect();
  await prisma.$connect();
  history = await repository.history({ callerRef, subjectRef });
  assert.equal(history.decisions.length, 2);
  assert.equal(history.decisions[0]?.sourceRevision, "synthetic:revision:1");
  assert.equal(history.decisions[1]?.sourceRevision, "synthetic:revision:1");
  console.log(
    "Synthetic decision DB smoke passed: concurrent idempotency, conflict audit, immutable correction link, unauthorized revision link rejection, append-only records, metadata-only history, and reconnect persistence.",
  );
} finally {
  await prisma.$disconnect();
}
