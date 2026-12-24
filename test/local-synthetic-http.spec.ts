import assert from "node:assert/strict";
import { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { Test } from "@nestjs/testing";
import { ConfigService } from "@nestjs/config";
import {
  CASE_FOUNDATION_GATE,
  CASE_REPOSITORY,
} from "../src/modules/cases/application/case-authorization.port.js";
import { CaseManagementService } from "../src/modules/cases/application/case-management.service.js";
import { CaseConflictError } from "../src/modules/cases/domain/case.js";
import { SyntheticCommunityReportIntakeService } from "../src/modules/cases/application/synthetic-community-report-intake.service.js";
import { COMMUNITY_REPORT_INBOX } from "../src/modules/cases/application/community-report-inbox.port.js";
import { TestOnlyInMemoryCommunityReportInbox } from "./support/community-report-inbox.js";
import type { CaseAction } from "../src/modules/cases/application/case.repository.js";
import { LOCAL_CASE_AUTHENTICATOR } from "../src/modules/cases/http/local-synthetic-auth.js";
import { LocalSyntheticCaseController } from "../src/modules/cases/http/local-synthetic-case.controller.js";
import { requestCorrelationLogger } from "../src/common/request-logging.middleware.js";

let app: Awaited<ReturnType<typeof makeApp>>;
let baseUrl: string;
let denial: [string, CaseAction] | undefined;
const caseRecords = new Map<string, { input: unknown; revision: number }>();

async function makeApp() {
  const moduleRef = await Test.createTestingModule({
    controllers: [LocalSyntheticCaseController],
    providers: [
      {
        provide: CaseManagementService,
        useValue: {
          assertCanCreate: async () => undefined,
          create: async (
            rawInput: unknown,
            principal: { actorRef: string },
          ) => {
            const input = rawInput as {
              caseKey?: string;
              sourceReferences?: unknown[];
            };
            if (!input.caseKey || !input.sourceReferences) {
              return { input: rawInput, actorRef: principal.actorRef };
            }
            const existing = caseRecords.get(input.caseKey);
            if (
              existing &&
              JSON.stringify(existing.input) !== JSON.stringify(rawInput)
            ) {
              throw new CaseConflictError("Synthetic idempotency conflict");
            }
            caseRecords.set(input.caseKey, { input: rawInput, revision: 1 });
            return {
              caseKey: input.caseKey,
              revision: 1,
              auditEvents: [
                { action: existing ? "CASE_CREATE_REPLAY" : "CASE_CREATED" },
              ],
            };
          },
        },
      },
      SyntheticCommunityReportIntakeService,
      {
        provide: COMMUNITY_REPORT_INBOX,
        useValue: new TestOnlyInMemoryCommunityReportInbox(),
      },
      {
        provide: ConfigService,
        useValue: {
          getOrThrow: (key: string) =>
            key === "NODE_ENV" ? "development" : undefined,
        },
      },
      {
        provide: LOCAL_CASE_AUTHENTICATOR,
        useValue: {
          authenticate: (header?: string) =>
            header === `Bearer ${"s".repeat(40)}`
              ? { actorRef: "synthetic:local-admin", role: "SYNTHETIC_ADMIN" }
              : null,
        },
      },
      {
        provide: CASE_FOUNDATION_GATE,
        useValue: {
          isEnabled: () => true,
          canRecordSyntheticAudit: () => true,
        },
      },
      {
        provide: CASE_REPOSITORY,
        useValue: {
          recordAuthorizationDenial: async (
            key: string,
            action: CaseAction,
          ) => {
            denial = [key, action];
          },
        },
      },
    ],
  }).compile();
  const testApp = moduleRef.createNestApplication({ logger: ["error"] });
  testApp.use(requestCorrelationLogger);
  await testApp.listen(0, "127.0.0.1");
  return testApp;
}

before(async () => {
  denial = undefined;
  caseRecords.clear();
  app = await makeApp();
  const address = app.getHttpServer().address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => app.close());

test("local API authenticates a fixed principal and audits anonymous denial", async () => {
  const request = {
    caseKey: "synthetic:case:http-test",
    purpose: "TEST_ONLY",
  };
  const denied = await fetch(`${baseUrl}/synthetic/cases`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
  });
  assert.equal(denied.status, 401);
  assert.deepEqual(denial, [request.caseKey, "CREATE_CASE"]);

  const allowed = await fetch(`${baseUrl}/synthetic/cases`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${"s".repeat(40)}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(request),
  });
  assert.equal(allowed.status, 201, await allowed.clone().text());
  assert.deepEqual(await allowed.json(), {
    input: request,
    actorRef: "synthetic:local-admin",
  });
});

test("synthetic Community handoff requires auth and creates only TEST_ONLY references", async () => {
  const body = {
    contractVersion: "1.0",
    sourceService: "community-service",
    sourceEventType: "community.report.submitted",
    sourceVersion: "1.0",
    occurredAt: "2026-12-15T00:00:00.000Z",
    eventRef: "synthetic:event:report-http",
    reportRef: "synthetic:community-report:report-http",
    communityRef: "synthetic:community:community-http",
  };
  const denied = await fetch(`${baseUrl}/synthetic/cases/community-reports`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  assert.equal(denied.status, 401);

  const accepted = await fetch(`${baseUrl}/synthetic/cases/community-reports`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${"s".repeat(40)}`,
    },
    body: JSON.stringify(body),
  });
  assert.equal(accepted.status, 200);
  const result = (await accepted.json()) as {
    status: string;
    caseKey: string;
    caseRevision: number;
    syntheticOnly: boolean;
  };
  assert.equal(result.status, "ACCEPTED");
  assert.equal(result.caseKey.startsWith("synthetic:case:"), true);
  assert.equal(result.caseRevision, 1);
  assert.equal(result.syntheticOnly, true);

  const duplicate = await fetch(
    `${baseUrl}/synthetic/cases/community-reports`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${"s".repeat(40)}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    },
  );
  assert.equal(duplicate.status, 200);
  assert.equal((await duplicate.json()).status, "DUPLICATE");

  const invalid = await fetch(`${baseUrl}/synthetic/cases/community-reports`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${"s".repeat(40)}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ ...body, contractVersion: "9.0" }),
  });
  assert.equal(invalid.status, 200);
  assert.equal((await invalid.json()).status, "INVALID");

  const conflict = await fetch(`${baseUrl}/synthetic/cases/community-reports`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${"s".repeat(40)}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      ...body,
      communityRef: "synthetic:community:other",
    }),
  });
  assert.equal(conflict.status, 200);
  assert.equal((await conflict.json()).status, "REJECTED");
});
