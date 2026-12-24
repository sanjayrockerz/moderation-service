import assert from "node:assert/strict";
import test from "node:test";
import {
  assignIndependentSyntheticReviewer,
  recordSyntheticOwnerReceipt,
  resolveSyntheticAppeal,
  submitSyntheticAppeal,
} from "../src/modules/appeals/domain/synthetic-appeal.js";
import { simulateSyntheticShadow } from "../src/modules/shadow/domain/shadow-simulation.js";
import type { SyntheticDecisionResult } from "../src/modules/decisioning/domain/contracts.js";
import { SyntheticAppealManagementService } from "../src/modules/appeals/application/synthetic-appeal-management.service.js";
import type { SyntheticAppealRepository } from "../src/modules/appeals/application/synthetic-appeal.repository.js";

const appealInput = {
  contractVersion: "1.0",
  appealId: "synthetic:appeal:fixture-1",
  decisionId: "synthetic:decision:fixture-1",
  requestRef: "synthetic:appeal-request:fixture-1",
  appellantRef: "synthetic:actor:appellant-1",
  originalReviewerRef: "synthetic:actor:reviewer-1",
};
const appellant = {
  actorRef: appealInput.appellantRef,
  role: "SYNTHETIC_APPELLANT" as const,
};
const coordinator = {
  actorRef: "synthetic:actor:coordinator-1",
  role: "SYNTHETIC_APPEAL_COORDINATOR" as const,
};
const appealReviewer = {
  actorRef: "synthetic:actor:independent-reviewer-1",
  role: "SYNTHETIC_APPEAL_REVIEWER" as const,
};

function reviewedAppeal(
  outcome: "UPHELD" | "MODIFIED" | "REVERSED" | "REMANDED" = "MODIFIED",
) {
  const submitted = submitSyntheticAppeal(appealInput, appellant);
  const assigned = assignIndependentSyntheticReviewer(
    submitted,
    appealReviewer.actorRef,
    coordinator,
  );
  return resolveSyntheticAppeal(assigned, outcome, appealReviewer);
}

test("appeal lifecycle enforces independent reviewer and append-only history", () => {
  assert.throws(() =>
    submitSyntheticAppeal(
      { ...appealInput, reasonText: "no content is permitted" },
      appellant,
    ),
  );
  assert.throws(() =>
    submitSyntheticAppeal(appealInput, {
      actorRef: "user-123",
      role: "SYNTHETIC_APPELLANT",
    }),
  );
  const submitted = submitSyntheticAppeal(appealInput, appellant);
  assert.equal(submitted.status, "SUBMITTED");
  assert.throws(() =>
    assignIndependentSyntheticReviewer(
      submitted,
      appealInput.appellantRef,
      coordinator,
    ),
  );
  assert.throws(() =>
    assignIndependentSyntheticReviewer(
      submitted,
      appealInput.originalReviewerRef,
      coordinator,
    ),
  );
  const assigned = assignIndependentSyntheticReviewer(
    submitted,
    appealReviewer.actorRef,
    coordinator,
  );
  assert.equal(submitted.status, "SUBMITTED");
  assert.equal(assigned.status, "UNDER_REVIEW");
  assert.throws(() => resolveSyntheticAppeal(assigned, "MODIFIED", appellant));
  const resolved = resolveSyntheticAppeal(assigned, "MODIFIED", appealReviewer);
  assert.equal(resolved.status, "RESOLVED");
  assert.equal(resolved.outcome, "MODIFIED");
  assert.deepEqual(
    resolved.audit.map((event) => event.sequence),
    [1, 2, 3, 4],
  );
  assert.equal(
    resolved.audit.some((event) => event.action.includes("RESTORE")),
    false,
  );
});

test("corrective request stays pending until a matching synthetic owner receipt", () => {
  const pending = reviewedAppeal();
  assert.equal(pending.correctiveRequest?.status, "PENDING");
  assert.throws(() =>
    recordSyntheticOwnerReceipt(
      pending,
      {
        contractVersion: "1.0",
        requestRef: "synthetic:correction:wrong",
        receiptRef: "synthetic:receipt:wrong",
        outcome: "ACKNOWLEDGED",
      },
      { actorRef: "synthetic:actor:owner", role: "SYNTHETIC_SOURCE_OWNER" },
    ),
  );
  assert.throws(() =>
    recordSyntheticOwnerReceipt(
      pending,
      {
        contractVersion: "1.0",
        requestRef: pending.correctiveRequest!.requestRef,
        receiptRef: "synthetic:receipt:denied",
        outcome: "ACKNOWLEDGED",
      },
      appellant,
    ),
  );
  const owner = {
    actorRef: "synthetic:actor:source-owner",
    role: "SYNTHETIC_SOURCE_OWNER" as const,
  };
  const receipt = {
    contractVersion: "1.0",
    requestRef: pending.correctiveRequest!.requestRef,
    receiptRef: "synthetic:receipt:owner-1",
    outcome: "PARTIAL" as const,
  };
  const recorded = recordSyntheticOwnerReceipt(pending, receipt, owner);
  assert.equal(recorded.correctiveRequest?.status, "PARTIAL");
  assert.equal(recorded.correctiveRequest?.receiptRef, receipt.receiptRef);
  assert.deepEqual(
    recordSyntheticOwnerReceipt(recorded, receipt, owner),
    recorded,
  );
  assert.equal(pending.correctiveRequest?.status, "PENDING");
  assert.throws(() =>
    recordSyntheticOwnerReceipt(
      recorded,
      { ...receipt, receiptRef: "synthetic:receipt:conflicting" },
      owner,
    ),
  );
});

test("upheld appeals create no corrective request and illegal transitions fail", () => {
  const submitted = submitSyntheticAppeal(appealInput, appellant);
  assert.throws(() =>
    resolveSyntheticAppeal(submitted, "UPHELD", appealReviewer),
  );
  const assigned = assignIndependentSyntheticReviewer(
    submitted,
    appealReviewer.actorRef,
    coordinator,
  );
  const upheld = resolveSyntheticAppeal(assigned, "UPHELD", appealReviewer);
  assert.equal(upheld.correctiveRequest, null);
  assert.throws(() =>
    resolveSyntheticAppeal(upheld, "REVERSED", appealReviewer),
  );
});

test("appeal management rejects wrong role before looking up an appeal", async () => {
  let reads = 0;
  const repository: SyntheticAppealRepository = {
    create: async (appeal) => ({ appeal, revision: 1 }),
    get: async () => {
      reads += 1;
      return null;
    },
    append: async () => {
      throw new Error("append should not be reached");
    },
  };
  const management = new SyntheticAppealManagementService(repository);
  await assert.rejects(
    management.assign(
      "synthetic:appeal:missing",
      "synthetic:actor:reviewer-2",
      appellant,
    ),
    /denied/i,
  );
  assert.equal(reads, 0);
});

test("shadow simulator emits an inert proposal and has no execution dependency", () => {
  let adapterCalls = 0;
  const testOnlyAdapter = { apply: () => (adapterCalls += 1) };
  const decision: SyntheticDecisionResult = {
    recordType: "DECISION",
    decisionId: "synthetic:decision:shadow-1",
    requestRef: "synthetic:request:shadow-1",
    outcome: "REVIEW_REQUIRED",
    subject: {
      sourceSystem: "synthetic-test",
      kind: "CONTENT",
      localId: "synthetic:subject:shadow-1",
      revision: "synthetic:revision:1",
    },
    source: {
      sourceSystem: "synthetic-test",
      recordType: "synthetic:report:v1",
      localId: "synthetic:report:shadow-1",
      revision: "synthetic:revision:1",
    },
    assessmentId: "synthetic:assessment:shadow-1",
    policyBinding: {
      policyId: "synthetic:policy:shadow-1",
      policyKey: "synthetic.test.shadow",
      version: 1,
    },
    policyBindings: [
      {
        policyId: "synthetic:policy:shadow-1",
        policyKey: "synthetic.test.shadow",
        version: 1,
      },
    ],
    policyEvaluation: { outcome: "MATCH", rules: [] },
    evidenceIntegrity: {
      status: "NOT_ASSESSED",
      evidenceKeys: [],
      reasons: [],
      scope: "REFERENCE_INTEGRITY_ONLY",
    },
    provenance: {
      requestRef: "synthetic:request:shadow-1",
      subjectRevision: "synthetic:revision:1",
      sourceRevision: "synthetic:revision:1",
      assessmentId: "synthetic:assessment:shadow-1",
      policyId: "synthetic:policy:shadow-1",
      policyVersion: 1,
      policySnapshotFingerprint: "synthetic:policy-snapshot:shadow-1",
      contextStatus: "AVAILABLE",
      authorityScopeRef: "synthetic:authority-scope:shadow-1",
    },
    assessment: null,
    trace: [{ step: "INPUT_VALIDATED", result: "VALID" }],
    syntheticOnly: true,
  };
  const result = simulateSyntheticShadow({
    decision,
    proposedAction: "SYNTHETIC_REVIEW_QUEUE",
  });
  assert.equal(result.outcome, "SIMULATED_ONLY");
  assert.equal(result.dispatchStatus, "NOT_DISPATCHED");
  assert.equal(result.policyVersion, 1);
  assert.equal(adapterCalls, 0);
  assert.throws(() =>
    simulateSyntheticShadow({
      decision,
      proposedAction: "NO_DOMAIN_CHANGE",
      adapter: testOnlyAdapter,
    }),
  );
  assert.equal(adapterCalls, 0);
});
