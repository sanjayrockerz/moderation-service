import assert from "node:assert/strict";
import test from "node:test";
import {
  ForbiddenException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { CaseConflictError } from "../src/modules/cases/domain/case.js";
import { SyntheticCommunityReportIntakeService } from "../src/modules/cases/application/synthetic-community-report-intake.service.js";
import type { SyntheticCaseRecord } from "../src/modules/cases/application/case.repository.js";
import type { SyntheticCasePrincipal } from "../src/modules/cases/application/case-authorization.port.js";
import { syntheticReportIntakeResultSchema } from "../src/modules/cases/domain/community-report-handoff.js";
import { TestOnlyInMemoryCommunityReportInbox } from "./support/community-report-inbox.js";

const principal: SyntheticCasePrincipal = {
  actorRef: "synthetic:actor:test-admin",
  role: "SYNTHETIC_ADMIN",
};

const body = {
  contractVersion: "1.0",
  sourceService: "community-service",
  sourceEventType: "community.report.submitted",
  sourceVersion: "1.0",
  occurredAt: "2026-12-15T00:00:00.000Z",
  eventRef: "synthetic:event:intake-one",
  reportRef: "synthetic:community-report:intake-one",
  communityRef: "synthetic:community:intake-one",
};

function service(
  create: (
    input: unknown,
    principal: SyntheticCasePrincipal,
  ) => Promise<Partial<SyntheticCaseRecord> & { caseKey: string }>,
) {
  const inbox = new TestOnlyInMemoryCommunityReportInbox();
  return new SyntheticCommunityReportIntakeService(
    { create, assertCanCreate: async () => undefined } as never,
    inbox as never,
  );
}

test("report intake returns accepted, then duplicate for stable semantic replay", async () => {
  let createCount = 0;
  const intake = service(async (input) => {
    createCount += 1;
    const value = input as { caseKey: string };
    return {
      caseKey: value.caseKey,
      revision: 1,
      auditEvents: [
        { action: createCount === 1 ? "CASE_CREATED" : "CASE_CREATE_REPLAY" },
      ],
    } as never;
  });
  assert.equal((await intake.accept(body, principal)).status, "ACCEPTED");
  assert.equal((await intake.accept(body, principal)).status, "DUPLICATE");
});

test("report intake distinguishes rejected conflicts, unavailable and invalid contracts", async () => {
  const conflict = service(async () => {
    throw new CaseConflictError("private conflict detail");
  });
  assert.deepEqual(await conflict.accept(body, principal), {
    status: "REJECTED",
    reason: "IDEMPOTENCY_CONFLICT",
    syntheticOnly: true,
  });

  const unavailable = service(async () => {
    throw new ServiceUnavailableException("private store detail");
  });
  assert.deepEqual(await unavailable.accept(body, principal), {
    status: "UNAVAILABLE",
    retryable: true,
    syntheticOnly: true,
  });

  const invalid = service(async () => {
    throw new Error("invalid contract reached persistence");
  });
  assert.equal(
    (await invalid.accept({ ...body, contractVersion: "9.0" }, principal))
      .status,
    "INVALID",
  );
  assert.equal(
    (
      await invalid.accept(
        { ...body, communityRef: "synthetic:message:wrong-kind" },
        principal,
      )
    ).status,
    "INVALID",
  );
  assert.equal(
    (
      await invalid.accept(
        { ...body, reporterId: "synthetic:actor:must-not-pass" },
        principal,
      )
    ).status,
    "INVALID",
  );
  assert.equal(
    (await invalid.accept({ ...body, sourceVersion: "2.0" }, principal)).status,
    "INVALID",
  );
  assert.equal(
    (
      await invalid.accept(
        { ...body, occurredAt: "not-a-timestamp" },
        principal,
      )
    ).status,
    "INVALID",
  );
});

test("report intake never converts authorization denial into acceptance", async () => {
  const denied = service(async () => {
    throw new ForbiddenException("denied");
  });
  await assert.rejects(denied.accept(body, principal), ForbiddenException);
});

test("pending, terminal failure and retryable failure are distinct contract outcomes", () => {
  assert.deepEqual(
    syntheticReportIntakeResultSchema.parse({
      status: "PENDING",
      intakeRef: "synthetic:intake:pending-example",
      syntheticOnly: true,
    }),
    {
      status: "PENDING",
      intakeRef: "synthetic:intake:pending-example",
      syntheticOnly: true,
    },
  );
});

test("report intake emits PENDING while a durable retry is not yet due", async () => {
  const inbox = new TestOnlyInMemoryCommunityReportInbox();
  const pendingUntil = new Date(Date.now() + 60_000);
  const originalReserve = inbox.reserve.bind(inbox);
  inbox.reserve = async (input) => {
    const row = await originalReserve(input);
    return { ...row, nextAttemptAt: pendingUntil };
  };
  let createCount = 0;
  const intake = new SyntheticCommunityReportIntakeService(
    {
      create: async () => {
        createCount += 1;
        throw new Error("case creation must wait until retry is due");
      },
      assertCanCreate: async () => undefined,
    } as never,
    inbox,
  );

  assert.deepEqual(await intake.accept(body, principal), {
    status: "PENDING",
    intakeRef: body.eventRef,
    syntheticOnly: true,
  });
  assert.equal(createCount, 0);
});

test("terminal intake failures are typed separately from retryable unavailability", () => {
  assert.equal(
    syntheticReportIntakeResultSchema.parse({
      status: "TERMINAL_FAILURE",
      intakeRef: "synthetic:intake:terminal",
      failureCode: "RETRY_EXHAUSTED",
      syntheticOnly: true,
    }).status,
    "TERMINAL_FAILURE",
  );
  assert.equal(
    syntheticReportIntakeResultSchema.parse({
      status: "UNAVAILABLE",
      retryable: false,
      syntheticOnly: true,
    }).retryable,
    false,
  );
});
