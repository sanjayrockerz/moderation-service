import assert from "node:assert/strict";
import test from "node:test";
import {
  anonymousChatReadbackSchema,
  anonymousChatReportSchema,
} from "../src/modules/local-integrations/anonymous-chat.contract.js";

const report = {
  contractVersion: "1.0",
  reportId: "11111111-1111-4111-8111-111111111111",
  roomRef: "22222222-2222-4222-8222-222222222222",
  messageRefs: ["33333333-3333-4333-8333-333333333333"],
  category: "HARASSMENT",
  sourceRevision: 1,
} as const;

test("anonymous chat v1 report accepts opaque UUID references", () => {
  assert.equal(
    anonymousChatReportSchema.parse(report).reportId,
    report.reportId,
  );
});

test("anonymous chat report rejects raw content and unknown fields", () => {
  assert.equal(
    anonymousChatReportSchema.safeParse({ ...report, body: "private" }).success,
    false,
  );
  assert.equal(
    anonymousChatReportSchema.safeParse({ ...report, reporterId: "x" }).success,
    false,
  );
});

test("anonymous chat category set covers the approved v1 categories", () => {
  for (const category of [
    "HARASSMENT",
    "HATE",
    "SEXUAL_CONTENT",
    "THREATS",
    "SPAM",
    "PRIVACY",
    "IMPERSONATION",
    "CHILD_SAFETY",
    "WELLBEING",
    "OTHER",
  ]) {
    assert.equal(
      anonymousChatReportSchema.safeParse({ ...report, category }).success,
      true,
    );
  }
});

test("readback explicitly limits responsible party to verified reported party", () => {
  const value = {
    reportId: report.reportId,
    roomRef: report.roomRef,
    caseId: "44444444-4444-4444-8444-444444444444",
    decisionRevision: null,
    outcome: null,
    findingId: null,
    policyRef: null,
    responsibleParty: null,
    appealState: "NONE",
  };
  assert.equal(anonymousChatReadbackSchema.safeParse(value).success, true);
  assert.equal(
    anonymousChatReadbackSchema.safeParse({
      ...value,
      responsibleParty: "REPORTER",
    }).success,
    false,
  );
});
