import assert from "node:assert/strict";
import "dotenv/config";
import { createHash, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createRequire } from "node:module";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module.js";
import { validateEnvironment } from "../src/config/environment.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import { requestCorrelationLogger } from "../src/common/request-logging.middleware.js";
import {
  localScopeFixtures,
  localSourceOperations,
  type ReportSource,
} from "../src/modules/local-integrations/source-report.contract.js";
import { SyntheticTransportReceipts } from "../src/modules/local-integrations/transport-receipts.service.js";
import { LocalSourceInboxRepository } from "../src/modules/local-integrations/local-source-inbox.repository.js";
import { SyntheticDecisionWorkflowService } from "../src/modules/decisioning/application/synthetic-decision-workflow.service.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

const databaseUrl = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const sources = Object.keys(localScopeFixtures) as ReportSource[];
const grants = sources.map((source) => ({
  subject: source + "-service",
  operations: [localSourceOperations[source]],
  sources: [source],
}));
const settings = validateEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  SYNTHETIC_CASES_ENABLED: "true",
  SYNTHETIC_WORKFLOW_ENABLED: "true",
  LOCAL_SYNTHETIC_ADMIN_TOKEN: "synthetic-local-test-token-000000000000",
  SERVICE_AUTH_PUBLIC_KEY_PEM: keys.publicKey
    .export({ type: "spki", format: "pem" })
    .toString(),
  SERVICE_AUTH_ISSUER: "local-fixture",
  SERVICE_AUTH_AUDIENCE: "moderation-local",
  SERVICE_AUTH_GRANTS_JSON: JSON.stringify([
    ...grants,
    ...["realtime-one", "realtime-two"].map((subject) => ({
      subject,
      operations: ["RECEIVE_REALTIME_RECEIPT"],
      sources: ["realtime"],
    })),
  ]),
});
function credential(
  source: ReportSource | "realtime",
  scope?: string,
  instance = "one",
  alternateSubject?: string,
) {
  const sub =
    alternateSubject ??
    (source === "realtime" ? "realtime-" + instance : source + "-service");
  const now = Math.floor(Date.now() / 1000);
  const encode = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const data =
    encode({ alg: "RS256", typ: "JWT", kid: "local" }) +
    "." +
    encode({
      iss: "local-fixture",
      aud: "moderation-local",
      sub,
      service: sub,
      jti: randomUUID(),
      iat: now,
      exp: now + 60,
      scope: [
        scope ??
          "moderation:" +
            source +
            (source === "realtime" ? ":receipt" : ":report"),
      ],
    });
  return (
    "Bearer " +
    data +
    "." +
    sign("RSA-SHA256", Buffer.from(data), keys.privateKey).toString("base64url")
  );
}
function actorFor(source: ReportSource) {
  const ref = createHash("sha256")
    .update(JSON.stringify(["local-fixture", source + "-service"]))
    .digest("hex");
  return "synthetic:actor:svc-" + ref.slice(0, 40);
}
async function start(config = settings) {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(config))
    .compile();
  const app = module.createNestApplication({ logger: false });
  app.use(requestCorrelationLogger);
  await app.listen(0, "127.0.0.1");
  const prisma = app.get(PrismaService);
  const identity = await prisma.$queryRaw<
    Array<{ database: string; role: string }>
  >`SELECT current_database() AS database, current_user AS role`;
  assert.equal(
    identity[0]?.database,
    decodeURIComponent(new URL(databaseUrl).pathname.slice(1)),
  );
  assert.equal(identity[0]?.role, "moderation_app");
  return {
    app,
    prisma,
    base:
      "http://127.0.0.1:" + (app.getHttpServer().address() as AddressInfo).port,
  };
}
async function post(base: string, path: string, body: unknown, auth?: string) {
  const res = await fetch(base + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(auth ? { authorization: auth } : {}),
    },
    body: JSON.stringify(body),
  });
  return {
    code: res.status,
    body: (await res.json()) as Record<string, unknown>,
  };
}
const run = randomUUID();
const reports = sources.map((source) => ({
  contractVersion: "1.0",
  syntheticOnly: true,
  source,
  reportRef: "synthetic:source-report:" + run,
  scopeRef: localScopeFixtures[source].scopeRef,
  messageRef: localScopeFixtures[source].messageRef,
  revision: localScopeFixtures[source].revision,
}));
let server = await start();
const results = new Map<string, { caseKey: unknown; decisionId: unknown }>();
try {
  for (const report of reports) {
    const path = "/internal/synthetic/source-reports/" + report.source;
    assert.equal(
      (await post(server.base, path + "/process", report)).code,
      401,
    );
    assert.equal(
      (
        await post(
          server.base,
          path + "/process",
          report,
          credential("realtime"),
        )
      ).code,
      403,
    );
    assert.equal(
      (
        await post(
          server.base,
          path + "/process",
          { ...report, reporterId: "forbidden" },
          credential(report.source),
        )
      ).code,
      400,
    );
    assert.equal(
      (
        await post(
          server.base,
          path + "/process",
          { ...report, revision: "synthetic:revision:old" },
          credential(report.source),
        )
      ).body.status,
      "STALE",
    );
    assert.equal(
      (
        await post(
          server.base,
          path + "/process",
          { ...report, messageRef: "synthetic:source-message:other" },
          credential(report.source),
        )
      ).body.status,
      "DENIED",
    );
    const result = await post(
      server.base,
      path + "/process",
      report,
      credential(report.source),
    );
    assert.equal(result.code, 201, JSON.stringify(result.body));
    assert.equal(result.body.status, "ACCEPTED", JSON.stringify(result.body));
    results.set(report.source, {
      caseKey: result.body.caseKey,
      decisionId: result.body.decisionId,
    });
    const conflict = await post(
      server.base,
      path + "/process",
      { ...report, messageRef: undefined },
      credential(report.source),
    );
    assert.equal(conflict.body.status, "CONFLICT");
    const incomplete = await post(
      server.base,
      path + "/process",
      {
        ...report,
        reportRef: "synthetic:source-report:" + run + "-incomplete",
        messageRef: undefined,
        revision: undefined,
      },
      credential(report.source),
    );
    assert.equal(incomplete.body.status, "INCOMPLETE_CONTEXT");
    assert.ok(incomplete.body.caseKey);
    const duplicates = await Promise.all(
      Array.from({ length: 4 }, () =>
        post(server.base, path + "/process", report, credential(report.source)),
      ),
    );
    for (const duplicate of duplicates) {
      assert.equal(
        duplicate.body.status,
        "DUPLICATE",
        JSON.stringify(duplicate.body),
      );
      assert.equal(duplicate.body.caseKey, result.body.caseKey);
      assert.equal(duplicate.body.decisionId, result.body.decisionId);
    }
    assert.equal(
      (
        await post(
          server.base,
          path + "/status",
          report,
          credential(report.source),
        )
      ).body.status,
      "ACCEPTED",
    );
  }
  const first = reports[0]!;
  // Simulate a crash after durable case linkage and before decision recording.
  const interrupted = {
    ...first,
    reportRef: "synthetic:source-report:" + run + "-interrupted",
  };
  const sourcePath = "/internal/synthetic/source-reports/" + first.source;
  const workflow = server.app.get(SyntheticDecisionWorkflowService);
  const execute = workflow.execute.bind(workflow);
  workflow.execute = async () => {
    throw new Error("synthetic interruption");
  };
  try {
    const failed = await post(
      server.base,
      sourcePath + "/process",
      interrupted,
      credential(first.source),
    );
    assert.equal(failed.body.status, "UNAVAILABLE");
  } finally {
    workflow.execute = execute;
  }
  const before = await post(
    server.base,
    sourcePath + "/status",
    interrupted,
    credential(first.source),
  );
  assert.equal(before.body.status, "ACCEPTED");
  assert.equal(before.body.decisionStatus, "NOT_RECORDED");
  const alternate = credential(
    first.source,
    undefined,
    "one",
    "alternate-service",
  );
  // Simulate a replacement principal in a separate server configuration.
  const replacement = await start({
    ...settings,
    SERVICE_AUTH_GRANTS_JSON: JSON.stringify([
      ...grants.filter((grant) => grant.sources[0] !== first.source),
      {
        subject: "alternate-service",
        operations: [localSourceOperations[first.source]],
        sources: [first.source],
      },
    ]),
  });
  try {
    assert.equal(
      (
        await post(
          replacement.base,
          sourcePath + "/status",
          interrupted,
          alternate,
        )
      ).body.status,
      "DENIED",
    );
    assert.equal(
      (
        await post(
          replacement.base,
          sourcePath + "/process",
          interrupted,
          alternate,
        )
      ).body.status,
      "DENIED",
    );
  } finally {
    await replacement.app.close();
  }
  const resumed = await post(
    server.base,
    sourcePath + "/process",
    interrupted,
    credential(first.source),
  );
  assert.equal(resumed.body.status, "DUPLICATE");
  assert.equal(resumed.body.caseKey, before.body.caseKey);
  const after = await post(
    server.base,
    sourcePath + "/status",
    interrupted,
    credential(first.source),
  );
  assert.equal(after.body.decisionStatus, "RECORDED");
  assert.equal(after.body.decisionId, resumed.body.decisionId);
  // Pre-migration entries cannot be silently assigned a submitting principal.
  await server.prisma.syntheticLocalSourceInbox.update({
    where: {
      source_reportRef: {
        source: first.source,
        reportRef: interrupted.reportRef,
      },
    },
    data: { submitterRef: null },
  });
  assert.equal(
    (
      await post(
        server.base,
        sourcePath + "/status",
        interrupted,
        credential(first.source),
      )
    ).body.status,
    "RECONCILIATION_REQUIRED",
  );
  assert.equal(
    (
      await post(
        server.base,
        sourcePath + "/process",
        interrupted,
        credential(first.source),
      )
    ).body.status,
    "RECONCILIATION_REQUIRED",
  );
  const recovery = {
    ...first,
    reportRef: "synthetic:source-report:" + run + "-recovery",
  };
  const inbox = server.app.get(LocalSourceInboxRepository);
  const old = await inbox.claim(recovery, actorFor(first.source));
  assert.equal(old.status, "CLAIMED");
  if (old.status !== "CLAIMED") throw new Error("Claim failed");
  await server.prisma.syntheticLocalSourceInbox.update({
    where: { id: old.id },
    data: { leaseUntil: new Date(0) },
  });
  const recovered = await post(
    server.base,
    "/internal/synthetic/source-reports/" + first.source + "/process",
    recovery,
    credential(first.source),
  );
  assert.equal(recovered.body.status, "ACCEPTED");
  assert.equal(
    await inbox.finish(old.id, old.attempt, recovered.body.caseKey as string),
    false,
  );
  const retry = {
    ...first,
    reportRef: "synthetic:source-report:" + run + "-retry",
  };
  for (let attempt = 1; attempt <= 5; attempt++) {
    const claimed = await inbox.claim(retry, actorFor(first.source));
    if (claimed.status !== "CLAIMED") throw new Error("Retry claim failed");
    await inbox.retry(claimed.id, claimed.attempt);
    await server.prisma.syntheticLocalSourceInbox.update({
      where: { id: claimed.id },
      data: { retryAt: new Date(0) },
    });
  }
  assert.equal(
    (await inbox.claim(retry, actorFor(first.source))).status,
    "TERMINAL_FAILURE",
  );
  const concurrent = {
    ...first,
    reportRef: "synthetic:source-report:" + run + "-concurrent",
  };
  const deliveries = await Promise.all(
    Array.from({ length: 5 }, () =>
      post(
        server.base,
        "/internal/synthetic/source-reports/" + first.source + "/process",
        concurrent,
        credential(first.source),
      ),
    ),
  );
  assert.equal(
    deliveries.filter((result) => result.body.status === "ACCEPTED").length,
    1,
  );
  assert.ok(
    deliveries.every((result) =>
      ["ACCEPTED", "DUPLICATE", "PENDING"].includes(String(result.body.status)),
    ),
  );
  const operationRef = "synthetic:transport-operation:" + run;
  const instances = [
    "synthetic:transport-instance:one",
    "synthetic:transport-instance:two",
  ];
  await server.app.get(SyntheticTransportReceipts).registerFixture({
    operationRef,
    generation: 2,
    owner: "community",
    instances,
  });
  const receipt = {
    contractVersion: "1.0",
    syntheticOnly: true,
    operationRef,
    generation: 2,
    instanceRef: instances[0],
    outcome: "DELIVERED",
  };
  const path = "/internal/synthetic/transport/realtime/receipts";
  const send = (body: unknown) =>
    post(
      server.base,
      path,
      body,
      credential(
        "realtime",
        undefined,
        (body as { instanceRef?: string }).instanceRef === instances[1]
          ? "two"
          : "one",
      ),
    );
  assert.equal(
    (await send({ ...receipt, generation: 1 })).body.status,
    "STALE",
  );
  assert.equal(
    (
      await send({
        ...receipt,
        instanceRef: "synthetic:transport-instance:other",
      })
    ).code,
    403,
  );
  assert.equal(
    (
      await post(
        server.base,
        path,
        { ...receipt, instanceRef: instances[1] },
        credential("realtime"),
      )
    ).code,
    403,
  );
  assert.equal(
    (await send({ ...receipt, outcome: "UNAVAILABLE" })).body.transportStatus,
    "PENDING",
  );
  let deliveredReceipt = receipt;
  if (process.env.COMMUNITY_REALTIME_SOURCE_ROOT) {
    const loader = createRequire(import.meta.url)(
      "./realtime-source-fixture-loader.mjs",
    ) as {
      captureRealtimeReceipt(
        root: string,
        source: unknown,
        instance: string,
      ): Promise<{
        eventType: string;
        sourceService: string;
        payload: {
          sourceEventId: string;
          banGeneration: number;
          consumerInstanceId: string;
          result: string;
        };
      }>;
    };
    const sourceEventId = randomUUID();
    const envelope = await loader.captureRealtimeReceipt(
      process.env.COMMUNITY_REALTIME_SOURCE_ROOT,
      {
        eventId: sourceEventId,
        communityId: "fixture-community",
        userId: "fixture-user",
        banGeneration: 2,
      },
      "one",
    );
    assert.equal(envelope.eventType, "community.ban.enforcement.ack.v1");
    assert.equal(envelope.sourceService, "realtime-service");
    assert.equal(envelope.payload.sourceEventId, sourceEventId);
    assert.equal(envelope.payload.banGeneration, 2);
    assert.equal(envelope.payload.consumerInstanceId, "one");
    assert.equal(envelope.payload.result, "ENFORCED");
    // The fake producer captured an encoding only. This does not prove an effect.
    deliveredReceipt = {
      ...receipt,
      generation: envelope.payload.banGeneration,
      instanceRef:
        "synthetic:transport-instance:" + envelope.payload.consumerInstanceId,
    };
    assert.ok(!JSON.stringify(deliveredReceipt).includes("fixture-user"));
  }
  assert.equal((await send(deliveredReceipt)).body.transportStatus, "PARTIAL");
  assert.equal((await send(receipt)).body.status, "DUPLICATE");
  assert.equal(
    (await send({ ...receipt, outcome: "UNAVAILABLE" })).body.status,
    "STALE",
  );
  assert.equal(
    (await send({ ...receipt, instanceRef: instances[1] })).body
      .transportStatus,
    "DELIVERED",
  );
  await server.app.get(SyntheticTransportReceipts).registerFixture({
    operationRef,
    generation: 3,
    owner: "community",
    instances,
  });
  assert.equal((await send(receipt)).body.status, "STALE");
  assert.equal(
    (await send({ ...receipt, generation: 3 })).body.transportStatus,
    "PARTIAL",
  );
  await server.app.close();
  server = await start();
  for (const report of reports) {
    const replay = await post(
      server.base,
      "/internal/synthetic/source-reports/" + report.source + "/process",
      report,
      credential(report.source),
    );
    assert.equal(replay.body.status, "DUPLICATE", JSON.stringify(replay.body));
    assert.equal(replay.body.caseKey, results.get(report.source)?.caseKey);
    assert.equal(
      replay.body.decisionId,
      results.get(report.source)?.decisionId,
    );
  }
  console.log(
    "PASS synthetic receiver: four sources, authorization, stale/scope rejection, concurrent replay, restart and transport receipts",
  );
} finally {
  await server.app.close();
}
