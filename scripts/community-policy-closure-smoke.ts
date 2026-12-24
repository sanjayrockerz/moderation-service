import assert from "node:assert/strict";
import "dotenv/config";
import {
  generateKeyPairSync,
  randomBytes,
  randomUUID,
  sign,
} from "node:crypto";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module.js";
import { validateEnvironment } from "../src/config/environment.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import {
  SYNTHETIC_POLICY_FIXTURE_SOURCE,
  type SyntheticPolicyFixtureSource,
} from "../src/modules/decisioning/application/decision-pipeline.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

const databaseUrl = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const communityUrl = new URL(process.env.COMMUNITY_REPORT_DATABASE_URL ?? "");
const communityRoot = process.env.COMMUNITY_REPO_PATH;
if (
  process.env.NODE_ENV !== "test" ||
  !communityRoot ||
  communityUrl.protocol !== "postgresql:" ||
  communityUrl.hostname !== "127.0.0.1" ||
  communityUrl.username !== "community_test" ||
  communityUrl.search ||
  communityUrl.hash ||
  !/^\/community_[a-f0-9]{32}_validation$/.test(communityUrl.pathname)
)
  throw new Error("Dedicated disposable paired databases required");

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const admin = randomBytes(32).toString("hex");
const observer = randomBytes(32).toString("hex");
const settings = validateEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  SYNTHETIC_CASES_ENABLED: "true",
  SYNTHETIC_WORKFLOW_ENABLED: "true",
  SYNTHETIC_POLICY_ADMIN_ENABLED: "true",
  POLICY_ACTIVATION_ENABLED: "true",
  LOCAL_SYNTHETIC_ADMIN_TOKEN: admin,
  LOCAL_SYNTHETIC_OBSERVER_TOKEN: observer,
  SERVICE_AUTH_PUBLIC_KEY_PEM: keys.publicKey
    .export({ type: "spki", format: "pem" })
    .toString(),
  SERVICE_AUTH_ISSUER: "synthetic-paired-issuer",
  SERVICE_AUTH_AUDIENCE: "moderation-paired",
  SERVICE_AUTH_GRANTS_JSON: JSON.stringify([
    {
      subject: "community-paired",
      operations: ["PROCESS_COMMUNITY_REPORT"],
      sources: ["community-service"],
    },
  ]),
});
const encode = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const jwtData =
  encode({ alg: "RS256", typ: "JWT" }) +
  "." +
  encode({
    iss: "synthetic-paired-issuer",
    aud: "moderation-paired",
    sub: "community-paired",
    iat: now,
    exp: now + 240,
  });
const token =
  jwtData +
  "." +
  sign("RSA-SHA256", Buffer.from(jwtData), keys.privateKey).toString(
    "base64url",
  );
const config = new ConfigService(settings);
const module = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(ConfigService)
  .useValue(config)
  .compile();
const app = module.createNestApplication({ logger: ["error"] });
try {
  await app.listen(0, "127.0.0.1");
  const prisma = app.get(PrismaService);
  const [identity] = await prisma.$queryRaw<
    Array<{ database: string; role: string }>
  >`
    SELECT current_database() AS database, current_user AS role
  `;
  assert.equal(identity?.database, new URL(databaseUrl).pathname.slice(1));
  assert.equal(identity?.role, "moderation_app");
  const url =
    "http://127.0.0.1:" + (app.getHttpServer().address() as AddressInfo).port;
  const require = createRequire(import.meta.url);
  const runner = fileURLToPath(
    new URL("./paired-community-runner.cjs", import.meta.url),
  );
  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      process.execPath,
      ["--require", require.resolve("tsx/cjs"), runner],
      {
        env: {
          ...process.env,
          NODE_ENV: "test",
          DATABASE_URL: communityUrl.toString(),
          TSX_TSCONFIG_PATH: fileURLToPath(
            new URL("../tsconfig.json", import.meta.url),
          ),
          COMMUNITY_REPO_PATH: communityRoot,
          MODERATION_LOCAL_URL: url,
          MODERATION_SERVICE_TOKEN: token,
          MODERATION_CASE_TOKEN: admin,
        },
        stdio: "inherit",
      },
    );
    child.once("error", reject);
    child.once("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error("Paired Community runner failed")),
    );
  });
  assert.equal(await prisma.syntheticDecisionRecord.count(), 1);
  assert.equal(await prisma.syntheticCase.count(), 1);
  const inbox = await prisma.syntheticCommunityReportInbox.findFirstOrThrow();
  assert.equal(inbox.status, "ACCEPTED");
  assert.ok(inbox.caseKey);
  const decision = await prisma.syntheticDecisionRecord.findFirstOrThrow();
  assert.equal(decision.caseKey, inbox.caseKey);

  async function call(path: string, body?: unknown, bearer = admin) {
    return fetch(url + "/internal/synthetic/policies" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: "Bearer " + bearer,
        "content-type": "application/json",
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  const key = "synthetic.test.policy-admin-smoke";
  const version = { layer: "L1_CONTEXTUAL_PLATFORM", priority: 10 };
  assert.equal((await call("", { key, version }, observer)).status, 403);
  assert.equal(
    (await call("", { key, version: { ...version, content: "rejected" } }))
      .status,
    400,
  );
  assert.equal((await call("", { key, version })).status, 201);
  assert.equal((await call("/" + key + "/versions", version)).status, 201);
  config.set("POLICY_ACTIVATION_ENABLED", false);
  const activate = { version: 1, expectedActiveVersion: null, rollback: false };
  assert.equal((await call("/" + key + "/switch", activate)).status, 403);
  config.set("POLICY_ACTIVATION_ENABLED", true);
  assert.equal((await call("/" + key + "/switch", activate)).status, 200);
  const switched = await Promise.all(
    [1, 2].map(() =>
      call("/" + key + "/switch", {
        version: 2,
        expectedActiveVersion: 1,
        rollback: false,
      }),
    ),
  );
  assert.deepEqual(
    switched.map((response) => response.status).sort(),
    [200, 409],
  );
  assert.equal(
    (
      await call("/" + key + "/switch", {
        version: 1,
        expectedActiveVersion: 2,
        rollback: true,
      })
    ).status,
    200,
  );
  const policy = await prisma.policyDefinition.findUniqueOrThrow({
    where: { key },
    include: {
      versions: { include: { state: true }, orderBy: { version: "asc" } },
      auditEvents: true,
    },
  });
  assert.deepEqual(
    policy.versions.map((v) => v.state?.status),
    ["RETIRED", "RETIRED", "ACTIVE"],
  );
  assert.deepEqual(policy.versions[0]?.document, policy.versions[2]?.document);
  assert.ok(
    policy.auditEvents.some(
      (event) => event.reason === "rollback-to-version:1",
    ),
  );
  const other = "synthetic.test.policy-admin-other";
  assert.equal((await call("", { key: other, version })).status, 201);
  assert.equal((await call("/" + other + "/switch", activate)).status, 200);
  const preview = await call("/precedence", { keys: [key, other] });
  assert.equal(preview.status, 200);
  const plan = (await preview.json()) as { equalPrecedenceGroups: string[][] };
  assert.equal(plan.equalPrecedenceGroups.length, 1);
  // Activated database fixtures participate in the actual TEST_ONLY evaluator.
  const fixtureId = randomUUID();
  const evaluated = await fetch(
    url + "/internal/synthetic/community-reports/process",
    {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        contractVersion: "1.0",
        handoff: {
          contractVersion: "1.0",
          sourceService: "community-service",
          sourceEventType: "community.report.submitted",
          sourceVersion: "1.0",
          occurredAt: new Date().toISOString(),
          eventRef: "synthetic:event:" + fixtureId,
          reportRef: "synthetic:community-report:" + fixtureId,
          communityRef: "synthetic:community:" + fixtureId,
        },
        assessmentFixture: "FINDING_PRESENT",
      }),
    },
  );
  assert.equal(evaluated.status, 200);
  assert.equal(
    ((await evaluated.json()) as { outcome: string }).outcome,
    "POLICY_CONFLICT",
  );
  config.set("POLICY_ACTIVATION_ENABLED", false);
  const source = app.get<SyntheticPolicyFixtureSource>(
    SYNTHETIC_POLICY_FIXTURE_SOURCE,
  );
  assert.deepEqual(await source.list(), []);
  config.set("POLICY_ACTIVATION_ENABLED", true);
  await assert.rejects(
    prisma.$executeRaw`UPDATE policy_version SET priority = 99 WHERE id = ${policy.versions[0]!.id}::uuid`,
    /immutable/i,
  );
  console.log(
    "Policy administration: authorization, gates, concurrency, rollback, conflict and immutability passed",
  );
} finally {
  await app.close();
}
