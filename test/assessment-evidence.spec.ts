import assert from "node:assert/strict";
import test from "node:test";
import {
  SyntheticDecisionPipeline,
  type SyntheticAssessmentProvider,
} from "../src/modules/decisioning/application/decision-pipeline.js";
import { TestOnlyDeterministicAssessmentProvider } from "../src/modules/decisioning/infrastructure/test-only-deterministic-assessment.provider.js";
import { assessSyntheticEvidenceIntegrity } from "../src/modules/decisioning/domain/evidence-integrity.js";
import type { SyntheticAssessmentRequest } from "../src/modules/decisioning/domain/contracts.js";

const assessment: SyntheticAssessmentRequest = {
  contractVersion: "1.0",
  assessmentId: "synthetic:assessment:quality-fixture",
  subject: {
    sourceSystem: "synthetic-test",
    kind: "COLLECTIVE_ENTITY",
    localId: "synthetic:subject:quality-fixture",
    revision: "synthetic:revision:1",
  },
  source: {
    sourceSystem: "synthetic-test",
    recordType: "synthetic:report:v1",
    localId: "synthetic:report:quality-fixture",
    revision: "synthetic:revision:1",
  },
  contexts: [],
  contextState: "COMPLETE",
  fixture: "FINDING_PRESENT",
};

const provider = new TestOnlyDeterministicAssessmentProvider();

test("synthetic assessment evaluation suite is deterministic and reports provenance", async () => {
  const cases = [
    {
      fixture: "FINDING_PRESENT",
      status: "AVAILABLE",
      completeness: "COMPLETE",
      uncertainty: "NONE",
    },
    {
      fixture: "FINDING_ABSENT",
      status: "AVAILABLE",
      completeness: "COMPLETE",
      uncertainty: "NONE",
    },
    {
      fixture: "UNCERTAIN",
      status: "AVAILABLE",
      completeness: "COMPLETE",
      uncertainty: "PRESENT",
    },
    {
      fixture: "UNSUPPORTED",
      status: "UNSUPPORTED",
      completeness: "PARTIAL",
      uncertainty: "UNSUPPORTED",
    },
    {
      fixture: "UNAVAILABLE",
      status: "UNAVAILABLE",
      completeness: "UNAVAILABLE",
      uncertainty: "PRESENT",
    },
    {
      fixture: "FAILED",
      status: "FAILED",
      completeness: "UNAVAILABLE",
      uncertainty: "PRESENT",
    },
  ] as const;
  for (const row of cases) {
    const request = { ...assessment, fixture: row.fixture };
    const first = await provider.assess(request);
    const replay = await provider.assess(request);
    assert.deepEqual(first, replay);
    assert.equal(first.status, row.status);
    assert.equal(first.completeness, row.completeness);
    assert.equal(first.uncertainty, row.uncertainty);
    assert.equal(first.providerVersion, "1.0.0");
    assert.equal(first.provenance.sourceRevision, request.source.revision);
  }
});

test("assessment timeout and bounded input fail explicitly without policy evaluation", async () => {
  let policyReads = 0;
  const slow: SyntheticAssessmentProvider = {
    async assess() {
      return new Promise(() => undefined);
    },
  };
  const pipeline = new SyntheticDecisionPipeline(
    slow,
    {
      async list() {
        policyReads += 1;
        return [];
      },
    },
    5,
  );
  const result = await pipeline.execute({
    contractVersion: "1.0",
    requestRef: "synthetic:request:timeout",
    assessment,
    policyBinding: {
      policyId: "synthetic:policy:timeout",
      policyKey: "synthetic.test.timeout",
      version: 1,
    },
  });
  assert.equal(result.outcome, "ASSESSMENT_TIMEOUT");
  assert.equal(result.assessment?.status, "TIMEOUT");
  assert.equal(result.policyEvaluation.outcome, "NOT_EVALUATED");
  assert.equal(policyReads, 0);
  await assert.rejects(
    pipeline.execute({
      contractVersion: "1.0",
      requestRef: "synthetic:request:too-large",
      assessment,
      policyBinding: {
        policyId: "synthetic:policy:timeout",
        policyKey: "synthetic.test.timeout",
        version: 1,
      },
      padding: "x".repeat(17_000),
    }),
    /bounded input size/,
  );
});

test("evidence-reference integrity distinguishes missing, stale, unavailable, conflict and valid", () => {
  const base = {
    evidenceKey: "synthetic:evidence:one",
    sourceRef: "synthetic:source:report-one",
    expectedRevision: "synthetic:revision:1",
    observedRevision: "synthetic:revision:1",
  };
  assert.equal(
    assessSyntheticEvidenceIntegrity([]).status,
    "INSUFFICIENT_REFERENCES",
  );
  assert.equal(
    assessSyntheticEvidenceIntegrity([{ ...base, availability: "INCOMPLETE" }])
      .status,
    "INSUFFICIENT_REFERENCES",
  );
  assert.equal(
    assessSyntheticEvidenceIntegrity([
      {
        ...base,
        observedRevision: "synthetic:revision:2",
        availability: "STALE",
      },
    ]).status,
    "STALE_REFERENCES",
  );
  assert.equal(
    assessSyntheticEvidenceIntegrity([{ ...base, availability: "UNAVAILABLE" }])
      .status,
    "UNAVAILABLE_REFERENCES",
  );
  assert.equal(
    assessSyntheticEvidenceIntegrity([{ ...base, availability: "CONFLICTING" }])
      .status,
    "CONFLICTING_REFERENCES",
  );
  assert.equal(
    assessSyntheticEvidenceIntegrity([{ ...base, availability: "AVAILABLE" }])
      .status,
    "VALIDATED_REFERENCES",
  );
  assert.equal(
    assessSyntheticEvidenceIntegrity([{ ...base, availability: "AVAILABLE" }], {
      sourceRef: "synthetic:source:another-report",
      revision: "synthetic:revision:1",
    }).status,
    "CONFLICTING_REFERENCES",
  );
  assert.equal(
    assessSyntheticEvidenceIntegrity([{ ...base, availability: "AVAILABLE" }], {
      sourceRef: base.sourceRef,
      revision: "synthetic:revision:2",
    }).status,
    "STALE_REFERENCES",
  );
  assert.equal(
    assessSyntheticEvidenceIntegrity([
      { ...base, availability: "AVAILABLE" },
      { ...base, availability: "AVAILABLE" },
    ]).status,
    "CONFLICTING_REFERENCES",
  );
});

test("invalid evidence references stop assessment and policy evaluation", async () => {
  let providerCalls = 0;
  let policyReads = 0;
  const pipeline = new SyntheticDecisionPipeline(
    {
      async assess() {
        providerCalls += 1;
        return provider.assess(assessment);
      },
    },
    {
      async list() {
        policyReads += 1;
        return [];
      },
    },
  );
  const result = await pipeline.execute({
    contractVersion: "1.0",
    requestRef: "synthetic:request:evidence-stale",
    assessment,
    policyBinding: {
      policyId: "synthetic:policy:evidence",
      policyKey: "synthetic.test.evidence",
      version: 1,
    },
    evidenceObservations: [
      {
        evidenceKey: "synthetic:evidence:stale",
        sourceRef: assessment.source.localId,
        expectedRevision: "synthetic:revision:1",
        observedRevision: "synthetic:revision:2",
        availability: "STALE",
      },
    ],
  });
  assert.equal(result.outcome, "EVIDENCE_STALE");
  assert.equal(result.evidenceIntegrity.status, "STALE_REFERENCES");
  assert.equal(providerCalls, 0);
  assert.equal(policyReads, 0);
});
