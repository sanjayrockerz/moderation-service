import assert from "node:assert/strict";
import test from "node:test";
import {
  SyntheticDecisionPipeline,
  type SyntheticAssessmentProvider,
  type SyntheticPolicyFixtureSource,
} from "../src/modules/decisioning/application/decision-pipeline.js";
import type {
  SyntheticAssessmentRequest,
  SyntheticPolicyFixture,
} from "../src/modules/decisioning/domain/contracts.js";
import { TestOnlyDeterministicAssessmentProvider } from "../src/modules/decisioning/infrastructure/test-only-deterministic-assessment.provider.js";

const assessmentRequest: SyntheticAssessmentRequest = {
  contractVersion: "1.0",
  assessmentId: "synthetic:assessment:fixture-1",
  subject: {
    sourceSystem: "synthetic-test",
    kind: "CONTENT",
    localId: "synthetic:subject:fixture-1",
    revision: "synthetic:revision:1",
  },
  source: {
    sourceSystem: "synthetic-test",
    recordType: "synthetic:report:v1",
    localId: "synthetic:report:fixture-1",
    revision: "synthetic:revision:1",
  },
  contexts: [],
  contextState: "COMPLETE",
  fixture: "FINDING_PRESENT",
};

const policyFixture: SyntheticPolicyFixture = {
  policyId: "synthetic:policy:review-fixture",
  policyKey: "synthetic.test.review-fixture",
  version: 1,
  layer: "L1_CONTEXTUAL_PLATFORM",
  priority: 10,
  scope: {
    serviceId: "synthetic-test",
    subjectKinds: ["CONTENT"],
    environment: "test",
  },
  fixtureStatus: "TEST_ONLY",
  rule: {
    type: "FINDING_OUTCOME",
    categoryId: "synthetic:test:fixture-finding",
    expectedOutcome: "PRESENT",
  },
};

function providerFor(
  mode: SyntheticAssessmentRequest["fixture"] = "FINDING_PRESENT",
): SyntheticAssessmentProvider {
  return {
    async assess(input, signal) {
      const selected =
        mode === "FINDING_PRESENT" ? input : { ...input, fixture: mode };
      return new TestOnlyDeterministicAssessmentProvider().assess(
        selected,
        signal,
      );
    },
  };
}

function pipeline(options?: {
  fixture?: SyntheticAssessmentRequest["fixture"];
  policies?: readonly unknown[];
  provider?: SyntheticAssessmentProvider;
}) {
  const source: SyntheticPolicyFixtureSource = {
    async list() {
      return options?.policies ?? [policyFixture];
    },
  };
  return new SyntheticDecisionPipeline(
    options?.provider ?? providerFor(options?.fixture),
    source,
  );
}

function request(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: "1.0",
    requestRef: "synthetic:request:fixture-1",
    assessment: assessmentRequest,
    policyBinding: {
      policyId: policyFixture.policyId,
      policyKey: policyFixture.policyKey,
      version: policyFixture.version,
    },
    ...overrides,
  };
}

test("synthetic decision binds complete assessment, source revision, policy version and trace", async () => {
  const engine = pipeline();
  const first = await engine.execute(request());
  const replay = await engine.execute(request());
  assert.equal(first.outcome, "REVIEW_REQUIRED");
  assert.equal(first.policyBinding.version, 1);
  assert.equal(first.source.revision, "synthetic:revision:1");
  assert.equal(first.syntheticOnly, true);
  assert.equal(first.decisionId, replay.decisionId);
  assert.deepEqual(first, replay);
});

test("absence, uncertainty, incomplete context and provider outcomes stay distinct", async () => {
  assert.equal(
    (await pipeline({ fixture: "FINDING_ABSENT" }).execute(request())).outcome,
    "NO_MATCH",
  );
  assert.equal(
    (await pipeline({ fixture: "UNCERTAIN" }).execute(request())).outcome,
    "INSUFFICIENT_EVIDENCE",
  );
  assert.equal(
    (
      await pipeline().execute(
        request({
          assessment: { ...assessmentRequest, contextState: "INCOMPLETE" },
        }),
      )
    ).outcome,
    "INCOMPLETE_CONTEXT",
  );
  assert.equal(
    (await pipeline({ fixture: "UNSUPPORTED" }).execute(request())).outcome,
    "UNSUPPORTED_INPUT",
  );
  assert.equal(
    (await pipeline({ fixture: "UNAVAILABLE" }).execute(request())).outcome,
    "ASSESSMENT_UNAVAILABLE",
  );
  assert.equal(
    (await pipeline({ fixture: "FAILED" }).execute(request())).outcome,
    "ASSESSMENT_FAILED",
  );
});

test("equal-precedence policies conflict and never select a lexical winner", async () => {
  const tied: SyntheticPolicyFixture = {
    ...policyFixture,
    policyId: "synthetic:policy:second-review-fixture",
    policyKey: "synthetic.test.second-review-fixture",
  };
  const result = await pipeline({ policies: [policyFixture, tied] }).execute(
    request(),
  );
  assert.equal(result.outcome, "POLICY_CONFLICT");
  assert.equal(
    result.trace.some((entry) => entry.step === "POLICY_CONFLICT_FOUND"),
    true,
  );
});

test("hierarchical policy previews compose without a lower rule erasing a match", async () => {
  const lowerLayer: SyntheticPolicyFixture = {
    ...policyFixture,
    policyId: "synthetic:policy:lower-layer",
    policyKey: "synthetic.test.lower-layer",
    layer: "L2_DOMAIN_GOVERNANCE",
    priority: -5,
    rule: { ...policyFixture.rule, expectedOutcome: "ABSENT" },
  };
  const result = await pipeline({
    policies: [lowerLayer, policyFixture],
  }).execute(request());
  assert.equal(result.outcome, "REVIEW_REQUIRED");
  assert.deepEqual(result.policyEvaluation, {
    outcome: "MATCH",
    rules: [
      {
        policyId: policyFixture.policyId,
        version: policyFixture.version,
        outcome: "MATCH",
      },
      {
        policyId: lowerLayer.policyId,
        version: lowerLayer.version,
        outcome: "NO_MATCH",
      },
    ],
  });
  assert.equal(result.policyBindings.length, 2);
});

test("unsupported and malformed test rules return explicit evaluator outcomes", async () => {
  const unsupported: SyntheticPolicyFixture = {
    ...policyFixture,
    rule: { type: "UNSUPPORTED_TEST_RULE" },
  };
  const unsupportedResult = await pipeline({ policies: [unsupported] }).execute(
    request(),
  );
  assert.equal(unsupportedResult.outcome, "UNSUPPORTED_RULE");
  assert.equal(unsupportedResult.policyEvaluation.outcome, "UNSUPPORTED_RULE");

  const malformed = {
    ...policyFixture,
    rule: { type: "FINDING_OUTCOME" },
  };
  const malformedResult = await pipeline({ policies: [malformed] }).execute(
    request(),
  );
  assert.equal(malformedResult.outcome, "EVALUATION_ERROR");
  assert.equal(malformedResult.policyEvaluation.outcome, "EVALUATION_ERROR");
});

test("policy preview accepts only explicitly TEST_ONLY fixtures", async () => {
  const productionLooking = { ...policyFixture, status: "ACTIVE" };
  const result = await pipeline({ policies: [productionLooking] }).execute(
    request(),
  );
  assert.equal(result.outcome, "EVALUATION_ERROR");
  assert.equal(JSON.stringify(result).includes("productionLooking"), false);
});

test("policy preview rejects multiple immutable versions of one policy", async () => {
  const result = await pipeline({
    policies: [
      { ...policyFixture, version: 1, priority: 10 },
      { ...policyFixture, version: 2, priority: 5 },
    ],
  }).execute(request());
  assert.equal(result.policyEvaluation.outcome, "EVALUATION_ERROR");
  assert.equal(result.policyBindings.length, 0);
});

test("stale subject and policy versions are explicit outcomes", async () => {
  const staleProvider: SyntheticAssessmentProvider = {
    async assess(input) {
      const valid = await providerFor().assess(input);
      if (valid.status !== "AVAILABLE") return valid;
      return {
        ...valid,
        assessment: {
          ...valid.assessment,
          subject: {
            ...valid.assessment.subject,
            revision: "synthetic:revision:older",
          },
        },
      };
    },
  };
  assert.equal(
    (await pipeline({ provider: staleProvider }).execute(request())).outcome,
    "STALE_SOURCE_REVISION",
  );
  assert.equal(
    (
      await pipeline({ policies: [{ ...policyFixture, version: 2 }] }).execute(
        request(),
      )
    ).outcome,
    "STALE_POLICY_VERSION",
  );
});

test("unavailable context and non-applicable policy do not reach rule evaluation", async () => {
  const denied = await pipeline().execute(
    request({
      assessment: { ...assessmentRequest, contextState: "DENIED" },
    }),
  );
  assert.equal(denied.outcome, "CONTEXT_DENIED");
  assert.equal(denied.policyEvaluation.outcome, "NOT_EVALUATED");

  const noScope = {
    ...policyFixture,
    scope: { serviceId: "community" as const },
  };
  const noMatch = await pipeline({ policies: [noScope] }).execute(request());
  assert.equal(noMatch.outcome, "NO_APPLICABLE_POLICY");
  assert.equal(noMatch.policyEvaluation.outcome, "NO_APPLICABLE_POLICY");
});

test("strict contract rejects unknown versions, real references and content fields", async () => {
  await assert.rejects(pipeline().execute(request({ contractVersion: "2.0" })));
  await assert.rejects(
    pipeline().execute(
      request({
        assessment: {
          ...assessmentRequest,
          reporterId: "real-user-id",
        },
      }),
    ),
  );
  await assert.rejects(
    pipeline().execute(
      request({
        assessment: {
          ...assessmentRequest,
          subject: { ...assessmentRequest.subject, localId: "user-1" },
        },
      }),
    ),
  );
});

test("provider results cannot echo arbitrary context, extension or duplicate findings", async () => {
  const malicious: SyntheticAssessmentProvider = {
    async assess(input) {
      const valid = await providerFor().assess(input);
      if (valid.status !== "AVAILABLE") return valid;
      return {
        ...valid,
        assessment: {
          ...valid.assessment,
          extensions: [{ content: "sensitive" }],
        },
      };
    },
  };
  const result = await pipeline({ provider: malicious }).execute(request());
  assert.equal(result.outcome, "ASSESSMENT_UNAVAILABLE");
  assert.equal(JSON.stringify(result).includes("sensitive"), false);
});

test("policy source failures are sanitized as unavailable", async () => {
  const source: SyntheticPolicyFixtureSource = {
    async list() {
      throw new Error("source failure with details");
    },
  };
  const engine = new SyntheticDecisionPipeline(providerFor(), source);
  const result = await engine.execute(request());
  assert.equal(result.outcome, "POLICY_UNAVAILABLE");
  assert.equal(result.policyEvaluation.outcome, "POLICY_UNAVAILABLE");
  assert.equal(JSON.stringify(result).includes("source failure"), false);
});
