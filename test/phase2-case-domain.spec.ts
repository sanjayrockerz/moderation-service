import assert from "node:assert/strict";
import test from "node:test";
import {
  syntheticCaseCreateSchema,
  syntheticCaseKeySchema,
  syntheticEvidenceReferenceSchema,
  syntheticSourceReferenceSchema,
} from "../src/modules/cases/domain/case.js";
import {
  toSyntheticCommunityReportCase,
  toSyntheticCommunityReportCaseFromReferences,
} from "../src/modules/cases/domain/community-report-handoff.js";

test("case identifiers and subject kinds require synthetic registered shapes", () => {
  assert.equal(
    syntheticCaseCreateSchema.safeParse({
      caseKey: "synthetic:case:example",
      purpose: "TEST_ONLY",
      subjects: [
        {
          sourceSystem: "synthetic-test",
          kind: "CONTENT",
          localId: "synthetic:subject-1",
        },
      ],
    }).success,
    true,
  );
  assert.equal(
    syntheticCaseCreateSchema.safeParse({
      caseKey: "prod:case-1",
      purpose: "TEST_ONLY",
    }).success,
    false,
  );
  assert.equal(
    syntheticCaseCreateSchema.safeParse({
      caseKey: "synthetic:case:example",
      purpose: "TEST_ONLY",
      subjects: [
        {
          sourceSystem: "synthetic-test",
          kind: "UNREGISTERED_KIND",
          localId: "synthetic:subject-1",
        },
      ],
    }).success,
    false,
  );
  assert.equal(
    syntheticCaseCreateSchema.safeParse({
      caseKey: "synthetic:case:example",
      purpose: "TEST_ONLY",
      internalNote: "must be rejected",
    }).success,
    false,
  );
  assert.equal(
    syntheticCaseKeySchema.safeParse("synthetic:case:x").success,
    true,
  );
  assert.equal(
    syntheticCaseCreateSchema.safeParse({
      caseKey: "synthetic:case:example",
      purpose: "TEST_ONLY",
      subjects: [
        {
          sourceSystem: "synthetic-test",
          kind: "CONTENT",
          localId: "synthetic:subject-1",
        },
        {
          sourceSystem: "synthetic-test",
          kind: "CONTENT",
          localId: "synthetic:subject-1",
        },
      ],
    }).success,
    false,
  );
});

test("Community synthetic report handoff is minimal, versioned, and replay stable", () => {
  const handoff = {
    contractVersion: "1.0",
    sourceService: "community-service",
    sourceEventType: "community.report.submitted",
    sourceVersion: "1.0",
    occurredAt: "2026-12-15T00:00:00.000Z",
    eventRef: "synthetic:event:report-1",
    reportRef: "synthetic:community-report:report-1",
    communityRef: "synthetic:community:community-1",
  };
  const first = toSyntheticCommunityReportCase(handoff);
  const fromPersistedReferences = toSyntheticCommunityReportCaseFromReferences({
    eventRef: handoff.eventRef,
    reportRef: handoff.reportRef,
    communityRef: handoff.communityRef,
  });
  assert.deepEqual(fromPersistedReferences, first);
  assert.equal("sourceService" in fromPersistedReferences, false);
  assert.throws(() =>
    toSyntheticCommunityReportCaseFromReferences({
      eventRef: handoff.eventRef,
      reportRef: handoff.reportRef,
      communityRef: handoff.communityRef,
      sourceService: "community-service",
    }),
  );
  const replay = toSyntheticCommunityReportCase(handoff);
  assert.deepEqual(replay, first);
  assert.equal(first.purpose, "TEST_ONLY");
  assert.equal(first.sourceReferences.length, 3);
  assert.equal(
    first.sourceReferences.some(
      (reference) => reference.localId === handoff.reportRef,
    ),
    true,
  );
  assert.equal(
    first.sourceReferences.some(
      (reference) => reference.localId === handoff.eventRef,
    ),
    true,
  );
  assert.equal(
    first.sourceReferences.some(
      (reference) => reference.localId === handoff.communityRef,
    ),
    true,
  );
  assert.throws(() =>
    toSyntheticCommunityReportCase({ ...handoff, reporterId: "user-1" }),
  );
  assert.throws(() =>
    toSyntheticCommunityReportCase({ ...handoff, reportRef: "report-real-1" }),
  );
  assert.throws(() =>
    toSyntheticCommunityReportCase({ ...handoff, description: "content" }),
  );
});

test("all approved M2 subject extension kinds are explicitly accepted in test scope", () => {
  const kinds = [
    "CONTENT",
    "INTERACTION",
    "BEHAVIOR",
    "INDIVIDUAL_ACTOR",
    "COLLECTIVE_ENTITY",
  ] as const;
  for (const [index, kind] of kinds.entries()) {
    assert.equal(
      syntheticCaseCreateSchema.safeParse({
        caseKey: `synthetic:case:kind-${index}`,
        purpose: "TEST_ONLY",
        subjects: [
          {
            sourceSystem: "synthetic-test",
            kind,
            localId: `synthetic:subject:${index}`,
          },
        ],
      }).success,
      true,
      kind,
    );
  }
});

test("source and evidence references are typed, synthetic, and payload-free", () => {
  const source = {
    sourceSystem: "synthetic-test",
    recordType: "synthetic:message-ref",
    localId: "synthetic:message-1",
    revision: "synthetic:revision-1",
  };
  assert.equal(syntheticSourceReferenceSchema.safeParse(source).success, true);
  assert.equal(
    syntheticSourceReferenceSchema.safeParse({
      ...source,
      sourceSystem: "anonymous-chat",
    }).success,
    false,
  );
  assert.equal(
    syntheticEvidenceReferenceSchema.safeParse({
      evidenceKey: "synthetic:evidence-1",
      referenceKind: "SOURCE_RECORD_REF",
      source,
      content: "not allowed",
    }).success,
    false,
  );
  assert.equal(
    syntheticEvidenceReferenceSchema.safeParse({
      evidenceKey: "synthetic:evidence-1",
      referenceKind: "UNAPPROVED_TYPE",
      source,
    }).success,
    false,
  );
});
