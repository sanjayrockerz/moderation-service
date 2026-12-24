import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module.js";
import { validateEnvironment } from "../src/config/environment.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import { CASE_REPOSITORY } from "../src/modules/cases/application/case-authorization.port.js";
import type {
  CaseRepository,
  CaseUnitOfWork,
  SyntheticCaseRecord,
} from "../src/modules/cases/application/case.repository.js";
import { COMMUNITY_REPORT_INBOX } from "../src/modules/cases/application/community-report-inbox.port.js";
import { SYNTHETIC_DECISION_REPOSITORY } from "../src/modules/decisioning/application/decision.repository.js";
import { TestOnlyInMemorySyntheticDecisionRepository } from "../src/modules/decisioning/infrastructure/test-only-in-memory-decision.repository.js";
import {
  SERVICE_ACCESS_AUDIT,
  type ServiceAccessEvent,
} from "../src/modules/service-auth/service-access.guard.js";
import { TestOnlyInMemoryCommunityReportInbox } from "./support/community-report-inbox.js";

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const otherKeys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const publicKey = keys.publicKey
  .export({ type: "spki", format: "pem" })
  .toString();
const settings = validateEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:placeholder@127.0.0.1:54329/not_connected",
  SYNTHETIC_CASES_ENABLED: "true",
  SYNTHETIC_WORKFLOW_ENABLED: "true",
  LOCAL_SYNTHETIC_ADMIN_TOKEN: "test-only-local-token-0000000000000000",
  SERVICE_AUTH_PUBLIC_KEY_PEM: publicKey,
  SERVICE_AUTH_ISSUER: "synthetic-issuer",
  SERVICE_AUTH_AUDIENCE: "moderation-local",
  SERVICE_AUTH_GRANTS_JSON: JSON.stringify([
    {
      subject: "community-test",
      operations: ["PROCESS_COMMUNITY_REPORT"],
      sources: ["community-service"],
    },
  ]),
});

function token(
  claims: Record<string, unknown> = {},
  key = keys.privateKey,
  header: Record<string, unknown> = {},
) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const data =
    encode({ alg: "RS256", typ: "JWT", ...header }) +
    "." +
    encode({
      iss: "synthetic-issuer",
      aud: "moderation-local",
      sub: "community-test",
      iat: now,
      exp: now + 120,
      ...claims,
    });
  return (
    data +
    "." +
    sign("RSA-SHA256", Buffer.from(data), key).toString("base64url")
  );
}

class TestCases implements CaseRepository {
  private readonly rows = new Map<string, SyntheticCaseRecord>();
  async get(key: string) {
    return this.rows.get(key) ?? null;
  }
  async recordAuthorizationDenial() {}
  async transaction<T>(work: (unit: CaseUnitOfWork) => Promise<T>): Promise<T> {
    const unsupported = async (): Promise<never> => {
      throw new Error("Unused test operation");
    };
    const unit: CaseUnitOfWork = {
      create: async (input) => {
        const prior = this.rows.get(input.caseKey);
        if (prior) return prior;
        const row: SyntheticCaseRecord = {
          id: input.caseKey,
          caseKey: input.caseKey,
          status: "OPEN",
          purpose: input.purpose,
          assignedToRef: null,
          revision: 1,
          createdAt: new Date(),
          updatedAt: new Date(),
          syntheticOnly: true,
          subjects: input.subjects,
          sourceReferences: input.sourceReferences,
          evidenceReferences: [],
          auditEvents: [],
          relations: [],
        };
        this.rows.set(input.caseKey, row);
        return row;
      },
      get: async (key) => this.rows.get(key) ?? null,
      addEvidenceReference: async (key, reference) => {
        const row = this.rows.get(key)!;
        const updated = {
          ...row,
          evidenceReferences: row.evidenceReferences.some(
            (r) => r.evidenceKey === reference.evidenceKey,
          )
            ? row.evidenceReferences
            : [...row.evidenceReferences, reference],
        };
        this.rows.set(key, updated);
        return updated;
      },
      associateSubject: unsupported,
      associateSource: unsupported,
      assign: unsupported,
      close: unsupported,
      reopen: unsupported,
      relate: unsupported,
    };
    return work(unit);
  }
}

const events: ServiceAccessEvent[] = [];
const decisions = new TestOnlyInMemorySyntheticDecisionRepository();
let failDecision = false;
const recordDecision = decisions.record.bind(decisions);
decisions.record = async (input) => {
  if (failDecision) throw new Error("Synthetic interrupted write");
  return recordDecision(input);
};
let app: Awaited<ReturnType<typeof makeApp>>;
let url: string;
let failAudit = false;
async function makeApp() {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(settings))
    .overrideProvider(PrismaService)
    .useValue({ ping: async () => undefined })
    .overrideProvider(CASE_REPOSITORY)
    .useValue(new TestCases())
    .overrideProvider(COMMUNITY_REPORT_INBOX)
    .useValue(new TestOnlyInMemoryCommunityReportInbox())
    .overrideProvider(SYNTHETIC_DECISION_REPOSITORY)
    .useValue(decisions)
    .overrideProvider(SERVICE_ACCESS_AUDIT)
    .useValue({
      append: async (event: ServiceAccessEvent) => {
        if (failAudit) throw new Error("test unavailable");
        events.push(event);
      },
    })
    .compile();
  const instance = module.createNestApplication({ logger: ["error"] });
  await instance.listen(0, "127.0.0.1");
  return instance;
}
before(async () => {
  app = await makeApp();
  url =
    "http://127.0.0.1:" +
    (app.getHttpServer().address() as AddressInfo).port +
    "/internal/synthetic/community-reports/process";
});
after(async () => {
  if (app) await app.close();
});

const body = {
  contractVersion: "1.0",
  handoff: {
    contractVersion: "1.0",
    sourceService: "community-service",
    sourceEventType: "community.report.submitted",
    sourceVersion: "1.0",
    occurredAt: "2026-12-15T00:00:00.000Z",
    eventRef: "synthetic:event:auth-workflow",
    reportRef: "synthetic:community-report:auth-workflow",
    communityRef: "synthetic:community:auth-workflow",
  },
  assessmentFixture: "FINDING_PRESENT",
};
function send(credential?: string, input: unknown = body) {
  return fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(credential ? { authorization: "Bearer " + credential } : {}),
    },
    body: JSON.stringify(input),
  });
}

test("rejects missing, forged, expired, wrong audience and algorithm credentials", async () => {
  const now = Math.floor(Date.now() / 1000);
  for (const credential of [
    undefined,
    token({}, otherKeys.privateKey),
    token({ exp: now - 1 }),
    token({ aud: "other" }),
    token({}, keys.privateKey, { alg: "none" }),
  ]) {
    assert.equal((await send(credential)).status, 401);
  }
  assert.equal((await send(token({ sub: "ungranted-service" }))).status, 403);
  assert.ok(
    events.some(
      (event) => event.outcome === "DENIED" && event.serviceRef !== null,
    ),
  );
  assert.ok(
    events.some(
      (event) =>
        event.outcome === "UNAUTHENTICATED" && event.serviceRef === null,
    ),
  );
  assert.ok(!JSON.stringify(events).includes("ungranted-service"));
});

test("signed service request runs the registered synthetic workflow and replays safely", async () => {
  const first = await send(token());
  assert.equal(first.status, 200);
  const result = (await first.json()) as {
    decisionId: string;
    caseKey: string;
    syntheticOnly: boolean;
    replayed: boolean;
  };
  assert.equal(result.syntheticOnly, true);
  assert.ok(result.caseKey.startsWith("synthetic:case:"));
  assert.equal(result.replayed, false);
  const replay = await send(token());
  const repeated = (await replay.json()) as typeof result;
  assert.equal(replay.status, 200);
  assert.equal(repeated.decisionId, result.decisionId);
  assert.equal(repeated.replayed, true);
  const history = await decisions.history({
    callerRef:
      "synthetic:actor:svc-" +
      events
        .find((event) => event.outcome === "ALLOWED")!
        .serviceRef!.slice(8, 48),
    subjectRef: body.handoff.communityRef,
  });
  assert.equal(history.decisions[0]?.caseKey, result.caseKey);
  assert.equal(history.decisions[0]?.caseRevision, 1);
  assert.equal(history.decisions[0]?.policyVersion, 3);
  assert.equal(
    (await send(token(), { ...body, assessmentFixture: "FINDING_ABSENT" }))
      .status,
    409,
  );
  assert.equal(
    (await send(token(), { ...body, actorRef: "forged" })).status,
    400,
  );
  assert.equal(
    (
      await send(token(), {
        ...body,
        handoff: { ...body.handoff, reporterId: "forbidden" },
      })
    ).status,
    400,
  );
});

test("a failed decision write can be retried against the linked case", async () => {
  const input = {
    ...body,
    handoff: {
      ...body.handoff,
      eventRef: "synthetic:event:interrupted",
      reportRef: "synthetic:community-report:interrupted",
      communityRef: "synthetic:community:interrupted",
    },
  };
  failDecision = true;
  try {
    assert.equal((await send(token(), input)).status, 503);
  } finally {
    failDecision = false;
  }
  const recovered = await send(token(), input);
  assert.equal(recovered.status, 200);
  const result = (await recovered.json()) as {
    intakeStatus: string;
    decisionId: string;
  };
  assert.equal(result.intakeStatus, "DUPLICATE");
  assert.ok(result.decisionId);
});

test("audit failure prevents workflow access", async () => {
  failAudit = true;
  try {
    assert.equal((await send(token())).status, 503);
  } finally {
    failAudit = false;
  }
});

test("configuration rejects partial authentication and production synthetic access", () => {
  const base = {
    DATABASE_URL: "postgresql://test:placeholder@localhost:54329/test",
  };
  assert.throws(() =>
    validateEnvironment({ ...base, SERVICE_AUTH_ISSUER: "issuer" }),
  );
  assert.throws(() =>
    validateEnvironment({
      ...base,
      NODE_ENV: "production",
      SYNTHETIC_WORKFLOW_ENABLED: "true",
    }),
  );
});
