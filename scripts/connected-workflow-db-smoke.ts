import assert from "node:assert/strict";
import "dotenv/config";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import type { AddressInfo } from "node:net";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module.js";
import { validateEnvironment } from "../src/config/environment.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import { requestCorrelationLogger } from "../src/common/request-logging.middleware.js";
import { PrismaSyntheticDecisionRepository } from "../src/modules/decisioning/infrastructure/prisma-synthetic-decision.repository.js";
import { DecisionRevisionConflictError } from "../src/modules/decisioning/application/decision.repository.js";
import { syntheticDecisionResultSchema } from "../src/modules/decisioning/domain/contracts.js";
import { syntheticContextResultSchema } from "../src/modules/context/application/synthetic-context-access.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

// The caller must supply an explicitly disposable local database.
const databaseUrl = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const expectedDatabase = decodeURIComponent(
  new URL(databaseUrl).pathname.slice(1),
);
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const settings = validateEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  SYNTHETIC_CASES_ENABLED: "true",
  SYNTHETIC_WORKFLOW_ENABLED: "true",
  LOCAL_SYNTHETIC_ADMIN_TOKEN: "synthetic-local-smoke-token-0000000000",
  SERVICE_AUTH_PUBLIC_KEY_PEM: keys.publicKey
    .export({ type: "spki", format: "pem" })
    .toString(),
  SERVICE_AUTH_ISSUER: "synthetic-smoke-issuer",
  SERVICE_AUTH_AUDIENCE: "moderation-smoke",
  SERVICE_AUTH_GRANTS_JSON: JSON.stringify([
    {
      subject: "community-smoke",
      operations: ["PROCESS_COMMUNITY_REPORT"],
      sources: ["community-service"],
    },
  ]),
});

function credential(subject = "community-smoke"): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const data =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({
      iss: "synthetic-smoke-issuer",
      aud: "moderation-smoke",
      sub: subject,
      iat: now,
      exp: now + 120,
    });
  return (
    data +
    "." +
    sign("RSA-SHA256", Buffer.from(data), keys.privateKey).toString("base64url")
  );
}

async function start() {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(settings))
    .compile();
  const app = module.createNestApplication({ logger: false });
  app.use(requestCorrelationLogger);
  await app.listen(0, "127.0.0.1");
  const prisma = app.get(PrismaService);
  const identity = await prisma.$queryRaw<
    Array<{ database: string; role: string }>
  >`
    SELECT current_database() AS database, current_user AS role
  `;
  if (
    identity[0]?.database !== expectedDatabase ||
    identity[0]?.role !== "moderation_app"
  ) {
    await app.close();
    throw new Error("Disposable database identity mismatch");
  }
  const url =
    "http://127.0.0.1:" +
    (app.getHttpServer().address() as AddressInfo).port +
    "/internal/synthetic/community-reports/process";
  return { app, prisma, url };
}

const id = randomUUID();
const requestId = randomUUID();
const body = {
  contractVersion: "1.0",
  handoff: {
    contractVersion: "1.0",
    sourceService: "community-service",
    sourceEventType: "community.report.submitted",
    sourceVersion: "1.0",
    occurredAt: "2026-12-15T00:00:00.000Z",
    eventRef: "synthetic:event:" + id,
    reportRef: "synthetic:community-report:" + id,
    communityRef: "synthetic:community:" + id,
  },
  assessmentFixture: "FINDING_PRESENT",
};
async function send(url: string, subject = "community-smoke") {
  return fetch(url, {
    method: "POST",
    headers: {
      authorization: "Bearer " + credential(subject),
      "content-type": "application/json",
      "x-request-id": requestId,
    },
    body: JSON.stringify(body),
  });
}

let runtime = await start();
try {
  assert.equal((await send(runtime.url, "ungranted-smoke")).status, 403);
  const first = await send(runtime.url);
  assert.equal(first.status, 200);
  const result = (await first.json()) as {
    decisionId: string;
    caseKey: string;
    replayed: boolean;
  };
  assert.equal(result.replayed, false);
  const row = await runtime.prisma.syntheticDecisionRecord.findUniqueOrThrow({
    where: { decisionId: result.decisionId },
  });
  assert.equal(row.caseKey, result.caseKey);
  assert.ok(row.caseRevision && row.caseRevision > 0);
  const repository = new PrismaSyntheticDecisionRepository(runtime.prisma);
  await assert.rejects(
    repository.record({
      callerRef: row.callerRef,
      idempotencyKey: "synthetic:idem:stale-" + id,
      requestFingerprint: "a".repeat(64),
      caseKey: result.caseKey,
      caseRevision: row.caseRevision + 1,
      decision: syntheticDecisionResultSchema.parse(row.evaluation),
      context: syntheticContextResultSchema.parse({
        contractVersion: "1.0",
        requestRef: "synthetic:context-request:" + id,
        purpose: "SYNTHETIC_CASE_REVIEW",
        status: "AVAILABLE",
        sourceSystem: "synthetic-test",
        revision: row.sourceRevision,
        fields: {
          subjectRef: row.subjectRef,
          sourceRef: row.sourceRef,
          revision: row.sourceRevision,
        },
        audit: {
          callerRef: row.callerRef,
          requestedFields: ["subjectRef", "sourceRef", "revision"],
          result: "AVAILABLE",
        },
        syntheticOnly: true,
      }),
    }),
    DecisionRevisionConflictError,
  );
  const access = await runtime.prisma.serviceAccessAudit.findMany({
    where: { requestId },
  });
  assert.ok(access.some((event) => event.outcome === "DENIED"));
  assert.ok(access.some((event) => event.outcome === "ALLOWED"));
  await assert.rejects(
    runtime.prisma.$executeRaw`
    UPDATE service_access_audit SET outcome = 'ALLOWED' WHERE request_id = ${requestId}::uuid
  `,
    /append only/i,
  );
  await runtime.app.close();
  runtime = await start();
  const replay = await send(runtime.url);
  assert.equal(replay.status, 200);
  const recovered = (await replay.json()) as typeof result;
  assert.equal(recovered.decisionId, result.decisionId);
  assert.equal(recovered.replayed, true);
  console.log(
    "Connected synthetic workflow DB smoke passed: scoped auth, immutable audit, case linkage and application restart replay.",
  );
} finally {
  await runtime.app.close();
}
