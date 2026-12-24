import assert from "node:assert/strict";
import test from "node:test";
import {
  DecisionIdentityConflictError,
  DecisionIdempotencyConflictError,
  DecisionRevisionConflictError,
} from "../src/modules/decisioning/application/decision.repository.js";
import { TestOnlyInMemorySyntheticDecisionRepository } from "../src/modules/decisioning/infrastructure/test-only-in-memory-decision.repository.js";
import { syntheticDecisionResultSchema } from "../src/modules/decisioning/domain/contracts.js";
import { syntheticContextResultSchema } from "../src/modules/context/application/synthetic-context-access.js";
import { PrismaSyntheticDecisionRepository } from "../src/modules/decisioning/infrastructure/prisma-synthetic-decision.repository.js";
import type { PrismaService } from "../src/infrastructure/database/prisma.service.js";

function decision(
  requestRef: string,
  outcome: "REVIEW_REQUIRED" | "NO_MATCH" = "REVIEW_REQUIRED",
) {
  return syntheticDecisionResultSchema.parse({
    recordType: "DECISION",
    decisionId: `synthetic:decision:${requestRef.slice("synthetic:request:".length)}`,
    requestRef,
    outcome,
    subject: {
      sourceSystem: "synthetic-test",
      kind: "COLLECTIVE_ENTITY",
      localId: "synthetic:subject:repo-test",
      revision: "synthetic:revision:1",
    },
    source: {
      sourceSystem: "synthetic-test",
      recordType: "synthetic:report:v1",
      localId: "synthetic:source:repo-test",
      revision: "synthetic:revision:1",
    },
    assessmentId: "synthetic:assessment:repo-test",
    policyBinding: {
      policyId: "synthetic:policy:repo-test",
      policyKey: "synthetic.test.repo-test",
      version: 1,
    },
    policyBindings: [
      {
        policyId: "synthetic:policy:repo-test",
        policyKey: "synthetic.test.repo-test",
        version: 1,
      },
    ],
    policyEvaluation: {
      outcome: outcome === "REVIEW_REQUIRED" ? "MATCH" : "NO_MATCH",
      rules: [],
    },
    evidenceIntegrity: {
      status: "NOT_ASSESSED",
      evidenceKeys: [],
      reasons: [],
      scope: "REFERENCE_INTEGRITY_ONLY",
    },
    provenance: {
      requestRef,
      subjectRevision: "synthetic:revision:1",
      sourceRevision: "synthetic:revision:1",
      assessmentId: "synthetic:assessment:repo-test",
      policyId: "synthetic:policy:repo-test",
      policyVersion: 1,
      policySnapshotFingerprint: "synthetic:policy-snapshot:repo-test",
      contextStatus: "AVAILABLE",
      authorityScopeRef: "synthetic:authority-scope:repo-test",
    },
    assessment: {
      status: "UNAVAILABLE",
      providerRef: "synthetic:provider:unconfigured",
      providerVersion: "0.0.0",
      ruleVersion: "synthetic:rules:unavailable:v1",
      provenance: {
        subjectRevision: "synthetic:revision:1",
        sourceRef: "synthetic:source:repo-test",
        sourceRevision: "synthetic:revision:1",
        contextRefs: [],
      },
      completeness: "UNAVAILABLE",
      uncertainty: "PRESENT",
    },
    trace: [{ step: "INPUT_VALIDATED", result: "VALID" }],
    syntheticOnly: true,
  });
}

const context = syntheticContextResultSchema.parse({
  contractVersion: "1.0",
  requestRef: "synthetic:context-request:repo-test",
  purpose: "SYNTHETIC_CASE_REVIEW",
  status: "AVAILABLE",
  sourceSystem: "synthetic-test",
  revision: "synthetic:revision:1",
  fields: {
    subjectRef: "synthetic:subject:repo-test",
    sourceRef: "synthetic:source:repo-test",
    revision: "synthetic:revision:1",
  },
  audit: {
    callerRef: "synthetic:actor:repo-test",
    requestedFields: ["subjectRef", "sourceRef", "revision"],
    result: "AVAILABLE",
  },
  syntheticOnly: true,
});

function input(options?: {
  requestRef?: string;
  fingerprint?: string;
  callerRef?: string;
  idempotencyKey?: string;
  supersedesDecisionId?: string;
  outcome?: "REVIEW_REQUIRED" | "NO_MATCH";
}) {
  return {
    callerRef: options?.callerRef ?? "synthetic:actor:repo-test",
    idempotencyKey: options?.idempotencyKey ?? "synthetic:idem:repo-test",
    requestFingerprint: options?.fingerprint ?? "normalized-request-a",
    decision: decision(
      options?.requestRef ?? "synthetic:request:repo-test",
      options?.outcome,
    ),
    context,
    ...(options?.supersedesDecisionId
      ? { supersedesDecisionId: options.supersedesDecisionId }
      : {}),
  };
}

test("a stale linked case revision rejects a new decision before insertion", async () => {
  let queries = 0;
  const transaction = {
    $queryRaw: async () =>
      ++queries === 1 ? [{ locked: 1 }] : [{ revision: 4, status: "OPEN" }],
    syntheticDecisionRecord: { findUnique: async () => null },
  };
  const prisma = {
    $transaction: async (work: (tx: typeof transaction) => Promise<unknown>) =>
      work(transaction),
  } as unknown as PrismaService;
  const repository = new PrismaSyntheticDecisionRepository(prisma);
  await assert.rejects(
    repository.record({
      ...input({ fingerprint: "a".repeat(64) }),
      caseKey: "synthetic:case:repo-test",
      caseRevision: 3,
    }),
    DecisionRevisionConflictError,
  );
  assert.equal(queries, 2);
});

test("decision repository replays the stored record for an identical scoped idempotency key", async () => {
  const repository = new TestOnlyInMemorySyntheticDecisionRepository();
  const first = await repository.record(input());
  const replay = await repository.record(input());
  assert.equal(first.replayed, false);
  assert.equal(replay.replayed, true);
  assert.equal(replay.decision.decisionId, first.decision.decisionId);
  assert.deepEqual(
    replay.auditEvents.map((event) => event.eventType),
    ["CONTEXT_ACCESS_RECORDED", "DECISION_RECORDED", "DECISION_REPLAYED"],
  );
});

test("same scoped key with changed semantic input conflicts without overwriting history", async () => {
  const repository = new TestOnlyInMemorySyntheticDecisionRepository();
  const first = await repository.record(input());
  await assert.rejects(
    repository.record(input({ fingerprint: "normalized-request-b" })),
    DecisionIdempotencyConflictError,
  );
  const history = await repository.history({
    callerRef: "synthetic:actor:repo-test",
    subjectRef: "synthetic:subject:repo-test",
  });
  assert.equal(history.decisions.length, 1);
  assert.equal(history.decisions[0]?.decisionId, first.decision.decisionId);
  assert.ok(
    history.auditEvents.some(
      (event) => event.eventType === "IDEMPOTENCY_CONFLICT",
    ),
  );
  assert.equal(
    JSON.stringify(history.auditEvents).includes("synthetic:source:repo-test"),
    false,
  );
});

test("decision IDs cannot be rebound through a different idempotency key", async () => {
  const repository = new TestOnlyInMemorySyntheticDecisionRepository();
  await repository.record(input());
  await assert.rejects(
    repository.record(input({ idempotencyKey: "synthetic:idem:other-key" })),
    DecisionIdentityConflictError,
  );
  const history = await repository.history({
    callerRef: "synthetic:actor:repo-test",
    subjectRef: "synthetic:subject:repo-test",
  });
  assert.equal(history.decisions.length, 1);
});

test("a correction is a new linked decision and never rewrites the original", async () => {
  const repository = new TestOnlyInMemorySyntheticDecisionRepository();
  const original = await repository.record(input());
  const revision = await repository.record(
    input({
      requestRef: "synthetic:request:repo-revision",
      idempotencyKey: "synthetic:idem:repo-revision",
      fingerprint: "normalized-revision-request",
      outcome: "NO_MATCH",
      supersedesDecisionId: original.decision.decisionId,
    }),
  );
  assert.equal(
    revision.decision.supersedesDecisionId,
    original.decision.decisionId,
  );
  assert.equal(original.decision.outcome, "REVIEW_REQUIRED");
  assert.equal(revision.decision.outcome, "NO_MATCH");
  const history = await repository.history({
    callerRef: "synthetic:actor:repo-test",
    subjectRef: "synthetic:subject:repo-test",
  });
  assert.equal(history.decisions.length, 2);
  assert.ok(
    history.auditEvents.some(
      (event) => event.eventType === "DECISION_SUPERSEDED",
    ),
  );
  assert.deepEqual(
    history.auditEvents.map((event) => event.sequence),
    history.auditEvents.map((_, index) => index + 1),
  );
  assert.equal(
    new Set(history.auditEvents.map((event) => event.sequence)).size,
    history.auditEvents.length,
  );
});

test("revision links cannot cross caller, subject or source ownership boundaries", async () => {
  const repository = new TestOnlyInMemorySyntheticDecisionRepository();
  const original = await repository.record(input());
  await assert.rejects(
    repository.record(
      input({
        callerRef: "synthetic:actor:other",
        idempotencyKey: "synthetic:idem:other",
        requestRef: "synthetic:request:other",
        supersedesDecisionId: original.decision.decisionId,
      }),
    ),
    DecisionRevisionConflictError,
  );
});
