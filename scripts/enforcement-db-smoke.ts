import assert from "node:assert/strict";
import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";
import {
  EnforcementAuthorizationDeniedError,
  ScriptedSyntheticDomainAdapter,
  SyntheticAdapterRegistry,
} from "../src/modules/enforcement/application/enforcement-ports.js";
import { EnforcementService } from "../src/modules/enforcement/application/enforcement.service.js";
import { PrismaEnforcementRepository } from "../src/modules/enforcement/infrastructure/prisma-enforcement.repository.js";
import type { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import type { SyntheticOperationKey } from "../src/modules/enforcement/domain/operation.js";

const connectionString = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 5_000,
    options: "-c timezone=UTC",
    max: 4,
  }),
});
const repository = new PrismaEnforcementRepository(
  prisma as unknown as PrismaService,
);
const actor = { actorReference: "synthetic:actor:enforcement-db-smoke" };
const authorization = { authorize: async () => actor };
const chatAdapter = new ScriptedSyntheticDomainAdapter(
  "CHAT_TEST",
  "chat-review",
);
const communityAdapter = new ScriptedSyntheticDomainAdapter(
  "COMMUNITY_TEST",
  "community-review",
);
const adapters = new SyntheticAdapterRegistry([chatAdapter, communityAdapter]);
const service = new EnforcementService(
  repository,
  authorization,
  { isEnabled: () => true },
  adapters,
);
const prefix = `synthetic:enforcement:${randomUUID()}`;
const opInput = (suffix: string, overrides: Record<string, unknown> = {}) => ({
  idempotencyKey: `${prefix}-${suffix}`,
  domain: "CHAT_TEST" as const,
  action: "RECORD_CHAT_REVIEW_MARKER" as const,
  scope: "MESSAGE_REFERENCE" as const,
  targetReference: `synthetic:chat-target:${suffix}`,
  decisionReference: `synthetic:decision:${suffix}`,
  policyVersionReference: `synthetic:policy-version:${suffix}`,
  expectedGeneration: 1,
  ...overrides,
});

try {
  await prisma.$connect();
  const concurrent = await Promise.all([
    service.create(opInput("idempotent")),
    service.create(opInput("idempotent")),
  ]);
  assert.equal(concurrent[0]!.id, concurrent[1]!.id);
  await assert.rejects(
    service.create(opInput("idempotent", { expectedGeneration: 2 })),
    /different operation/i,
  );
  assert.equal(
    (await repository.get(
      concurrent[0]!.idempotencyKey as SyntheticOperationKey,
      actor.actorReference,
    ))!.auditEvents.filter((event) => event.action === "OPERATION_CREATED")
      .length,
    1,
  );

  const attemptRace = await service.create(opInput("attempt-race"));
  const racedAttempts = await Promise.allSettled([
    repository.beginAttempt(
      attemptRace.idempotencyKey,
      actor.actorReference,
      new Date(),
    ),
    repository.beginAttempt(
      attemptRace.idempotencyKey,
      actor.actorReference,
      new Date(),
    ),
  ]);
  assert.equal(
    racedAttempts.filter((result) => result.status === "fulfilled").length,
    1,
  );
  assert.equal(
    racedAttempts.filter((result) => result.status === "rejected").length,
    1,
  );

  chatAdapter.seedTarget(opInput("applied").targetReference, 1);
  const appliedInput = opInput("applied");
  await service.create(appliedInput);
  const applied = await service.execute(appliedInput.idempotencyKey);
  assert.equal(applied.status, "APPLIED");
  assert.equal(
    applied.receipts.filter(
      (receipt) => receipt.stateApplied && receipt.outcome === "APPLIED",
    ).length,
    1,
  );
  const appliedReceipt = applied.receipts[0]!;
  const auditBeforeReplay = applied.auditEvents.length;
  await repository.recordReceipt(appliedReceipt, actor.actorReference);
  const replayedReceipt = await repository.get(
    appliedInput.idempotencyKey,
    actor.actorReference,
  );
  assert.equal(replayedReceipt!.status, "APPLIED");
  assert.equal(replayedReceipt!.auditEvents.length, auditBeforeReplay + 2); // exact duplicate is audited, then retrieval is audited
  await assert.rejects(
    repository.recordReceipt(
      { ...appliedReceipt, effectReference: "synthetic:effect:different" },
      actor.actorReference,
    ),
    /reused with different content/i,
  );
  const lateReceipt = {
    ...appliedReceipt,
    receiptKey: `synthetic:receipt:${randomUUID()}:late`,
    attemptNumber: 1,
  };
  const lateStored = await repository.recordReceipt(
    lateReceipt,
    actor.actorReference,
  );
  assert.equal(lateStored.status, "APPLIED");
  assert.equal(
    lateStored.receipts.find(
      (receipt) => receipt.receiptKey === lateReceipt.receiptKey,
    )?.stateApplied,
    false,
  );

  const partialInput = opInput("partial-retry");
  chatAdapter.seedTarget(partialInput.targetReference, 1);
  chatAdapter.queueOutcome("PARTIALLY_APPLIED");
  await service.create(partialInput);
  assert.equal(
    (await service.execute(partialInput.idempotencyKey)).status,
    "PARTIALLY_APPLIED",
  );
  const now = new Date();
  await repository.scheduleRetry(
    partialInput.idempotencyKey,
    new Date(now.getTime() + 60_000),
    actor.actorReference,
    now,
  );
  const retryAttempt = await repository.beginAttempt(
    partialInput.idempotencyKey,
    actor.actorReference,
    new Date(now.getTime() + 61_000),
  );
  const retryReceipt = await chatAdapter.apply(
    retryAttempt,
    retryAttempt.attemptCount,
  );
  const retried = await repository.recordReceipt(
    retryReceipt,
    actor.actorReference,
  );
  assert.equal(retried.status, "APPLIED");

  const reorderInput = opInput("reordered");
  chatAdapter.seedTarget(reorderInput.targetReference, 1);
  chatAdapter.queueOutcome("FAILED");
  await service.create(reorderInput);
  const failed = await service.execute(reorderInput.idempotencyKey);
  assert.equal(failed.status, "FAILED");
  const retryNow = new Date();
  await repository.scheduleRetry(
    reorderInput.idempotencyKey,
    new Date(retryNow.getTime() + 60_000),
    actor.actorReference,
    retryNow,
  );
  const attemptTwo = await repository.beginAttempt(
    reorderInput.idempotencyKey,
    actor.actorReference,
    new Date(retryNow.getTime() + 61_000),
  );
  const receiptTwo = await chatAdapter.apply(
    attemptTwo,
    attemptTwo.attemptCount,
  );
  const appliedTwo = await repository.recordReceipt(
    receiptTwo,
    actor.actorReference,
  );
  const lateOne = {
    ...failed.receipts[0]!,
    receiptKey: `synthetic:receipt:${randomUUID()}:late-one`,
    idempotencyKey: reorderInput.idempotencyKey,
    attemptNumber: 1,
  };
  const afterLateReceipt = await repository.recordReceipt(
    lateOne,
    actor.actorReference,
  );
  assert.equal(appliedTwo.status, "APPLIED");
  assert.equal(afterLateReceipt.status, "APPLIED");
  assert.equal(
    afterLateReceipt.receipts.find(
      (receipt) => receipt.receiptKey === lateOne.receiptKey,
    )?.stateApplied,
    false,
  );

  const staleInput = opInput("stale");
  chatAdapter.seedTarget(staleInput.targetReference, 7);
  await service.create(staleInput);
  assert.equal(
    (await service.execute(staleInput.idempotencyKey)).status,
    "STALE",
  );

  const oldPending = opInput("superseded");
  const successor = opInput("superseding-successor");
  successor.targetReference = oldPending.targetReference;
  await service.create(oldPending);
  await service.create(successor);
  assert.equal(
    (
      await service.supersede(
        oldPending.idempotencyKey,
        successor.idempotencyKey,
      )
    ).status,
    "SUPERSEDED",
  );
  await assert.rejects(
    service.supersede(successor.idempotencyKey, oldPending.idempotencyKey),
    /incompatible|pending/i,
  );

  const communityInput = opInput("community", {
    domain: "COMMUNITY_TEST",
    action: "RECORD_COMMUNITY_REVIEW_MARKER",
    scope: "ENTITY_REFERENCE",
    targetReference: "synthetic:community-entity:db-smoke",
  });
  communityAdapter.seedTarget(communityInput.targetReference, 1);
  await service.create(communityInput);
  assert.equal(
    (await service.execute(communityInput.idempotencyKey)).status,
    "APPLIED",
  );

  const reconcileInput = opInput("reconcile");
  chatAdapter.seedTarget(reconcileInput.targetReference, 1);
  await service.create(reconcileInput);
  const inFlight = await repository.beginAttempt(
    reconcileInput.idempotencyKey,
    actor.actorReference,
    new Date(),
  );
  await chatAdapter.apply(inFlight, inFlight.attemptCount); // Simulate domain success before central receipt persistence.
  await prisma.$disconnect();
  await prisma.$connect();
  const afterRestart = new EnforcementService(
    repository,
    authorization,
    { isEnabled: () => true },
    adapters,
  );
  const reconciled = await afterRestart.reconcile(
    reconcileInput.idempotencyKey,
  );
  assert.equal(reconciled.status, "APPLIED");

  const fencedInput = opInput("generation-fence");
  await service.create(fencedInput);
  const fenced = await repository.beginAttempt(
    fencedInput.idempotencyKey,
    actor.actorReference,
    new Date(),
  );
  await assert.rejects(
    repository.recordReceipt(
      {
        receiptKey: `synthetic:receipt:${randomUUID()}`,
        idempotencyKey: fenced.idempotencyKey,
        attemptNumber: fenced.attemptCount,
        adapterDomain: "CHAT_TEST",
        outcome: "APPLIED",
        observedGeneration: 99,
        effectReference: "synthetic:effect:fenced",
      },
      actor.actorReference,
    ),
    /generation mismatch/,
  );
  assert.equal(
    (await repository.get(fencedInput.idempotencyKey, actor.actorReference))
      ?.status,
    "IN_PROGRESS",
  );

  const boundedInput = opInput("bounded-retry");
  chatAdapter.seedTarget(boundedInput.targetReference, 1);
  await service.create(boundedInput);
  chatAdapter.queueOutcome("FAILED");
  let bounded = await service.execute(boundedInput.idempotencyKey);
  for (let attempt = 2; attempt <= 3; attempt++) {
    assert.equal(bounded.status, "FAILED");
    const retryAt = new Date(Date.now() + 10000);
    await repository.scheduleRetry(
      boundedInput.idempotencyKey,
      retryAt,
      actor.actorReference,
      new Date(),
    );
    bounded = await repository.beginAttempt(
      boundedInput.idempotencyKey,
      actor.actorReference,
      new Date(retryAt.getTime() + 1),
    );
    chatAdapter.queueOutcome("FAILED");
    bounded = await repository.recordReceipt(
      await chatAdapter.apply(bounded, bounded.attemptCount),
      actor.actorReference,
    );
  }
  await assert.rejects(
    repository.scheduleRetry(
      boundedInput.idempotencyKey,
      new Date(Date.now() + 10000),
      actor.actorReference,
      new Date(),
    ),
    /attempt limit/,
  );

  const denialKey = `${prefix}-denied` as SyntheticOperationKey;
  const deniedService = new EnforcementService(
    repository,
    {
      authorize: async () => {
        throw new EnforcementAuthorizationDeniedError();
      },
    },
    { isEnabled: () => true },
    adapters,
  );
  await assert.rejects(deniedService.create(opInput("denied")), /denied/i);
  const denial = await prisma.syntheticEnforcementAudit.findFirstOrThrow({
    where: { idempotencyKey: denialKey, action: "AUTHORIZATION_DENIED" },
  });
  assert.equal(denial.attemptedAction, "ISSUE_OPERATION");
  assert.equal(denial.outcome, "DENIED");

  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_enforcement_audit SET outcome = 'ALLOWED' WHERE idempotency_key = ${appliedInput.idempotencyKey}`,
    /append-only|immutable/i,
  );
  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_enforcement_operation SET status = 'APPLIED', revision = revision + 1 WHERE idempotency_key = ${concurrent[0]!.idempotencyKey}`,
    /receipt|invalid|transition/i,
  );
  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_enforcement_operation SET expected_generation = 2, revision = revision + 1 WHERE idempotency_key = ${concurrent[0]!.idempotencyKey}`,
    /identity is immutable/i,
  );
  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_enforcement_operation SET attempt_count = attempt_count + 2, revision = revision + 1 WHERE idempotency_key = ${concurrent[0]!.idempotencyKey}`,
    /attempt count changes only/i,
  );
  await assert.rejects(
    prisma.syntheticEnforcementOperation.create({
      data: {
        ...opInput("invalid-prefix"),
        idempotencyKey: "not-synthetic",
        syntheticOnly: false,
      },
    }),
    /check constraint/i,
  );
  const metric = await repository.metrics(new Date());
  assert.ok(metric.pendingCount >= 1);
  assert.ok(metric.oldestPendingAgeMs >= 0);
  assert.ok(metric.acknowledgementCount >= 5);
  assert.ok(metric.retryCount >= 2);
  assert.ok(metric.failureCount >= 1);
  assert.ok(metric.reconciliationCount >= 1);

  await prisma.$disconnect();
  await prisma.$connect();
  assert.equal(
    (await repository.get(appliedInput.idempotencyKey, actor.actorReference))!
      .status,
    "APPLIED",
  );
  console.log(
    "Synthetic enforcement DB smoke passed: concurrent idempotency, conflict, applied receipt, partial retry, reordered receipt, stale revision, authorization audit, append-only history, gate-safe reconciliation after reconnect, and persistence verified.",
  );
} finally {
  await prisma.$disconnect();
}
