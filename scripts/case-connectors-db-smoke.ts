import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module.js";
import { validateEnvironment } from "../src/config/environment.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import { CaseManagementService } from "../src/modules/cases/application/case-management.service.js";
import { SyntheticConnectorService } from "../src/modules/local-integrations/synthetic-connector.service.js";
import { SyntheticTransportReceipts } from "../src/modules/local-integrations/transport-receipts.service.js";
import {
  localScopeFixtures,
  localSourceOperations,
} from "../src/modules/local-integrations/source-report.contract.js";
import { syntheticConnectorRequestSchema } from "../src/modules/local-integrations/connector-contract.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

const url = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const sources = [
  "anonymous-chat",
  "normal-dm",
  "normal-group-chat",
  "community-messaging",
] as const;
const grants = [
  {
    subject: "community-test",
    operations: ["PROCESS_COMMUNITY_REPORT"],
    sources: ["community-service"],
  },
  ...sources.map((source) => ({
    subject: source,
    operations: [localSourceOperations[source]],
    sources: [source],
  })),
  {
    subject: "realtime-one",
    operations: ["RECEIVE_REALTIME_RECEIPT"],
    sources: ["realtime"],
  },
];
const settings = validateEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: url,
  SYNTHETIC_CASES_ENABLED: "true",
  SYNTHETIC_WORKFLOW_ENABLED: "true",
  LOCAL_SYNTHETIC_ADMIN_TOKEN: "synthetic-local-test-token-000000000000",
  SERVICE_AUTH_PUBLIC_KEY_PEM: keys.publicKey
    .export({ type: "spki", format: "pem" })
    .toString(),
  SERVICE_AUTH_ISSUER: "synthetic-connectors",
  SERVICE_AUTH_AUDIENCE: "moderation-local",
  SERVICE_AUTH_GRANTS_JSON: JSON.stringify(grants),
});
function credential(subject: string, source: string) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const data =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({
      iss: "synthetic-connectors",
      aud: "moderation-local",
      sub: subject,
      service: subject,
      scope: [
        "moderation:" +
          source +
          (source === "realtime" ? ":receipt" : ":report"),
      ],
      jti: randomUUID(),
      iat: now,
      exp: now + 120,
    });
  return (
    "Bearer " +
    data +
    "." +
    sign("RSA-SHA256", Buffer.from(data), keys.privateKey).toString("base64url")
  );
}
const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(ConfigService)
  .useValue(new ConfigService(settings))
  .compile();
await moduleRef.init();
const prisma = moduleRef.get(PrismaService);
const connector = moduleRef.get(SyntheticConnectorService);
const token = randomUUID();
const base = {
  contractVersion: "1.0",
  syntheticOnly: true,
  requestRef: "synthetic:connector-request:" + token,
};
try {
  const db = await prisma.$queryRaw<
    Array<{ name: string; role: string }>
  >`SELECT current_database() AS name, current_user AS role`;
  assert.equal(db[0]?.name, new URL(url).pathname.slice(1));
  assert.equal(db[0]?.role, "moderation_app");
  for (const source of sources) {
    const fixture = localScopeFixtures[source];
    const report = {
      contractVersion: "1.0",
      syntheticOnly: true,
      source,
      reportRef: "synthetic:source-report:" + token,
      scopeRef: fixture.scopeRef,
      messageRef: fixture.messageRef,
      revision: fixture.revision,
    };
    const request = { ...base, track: source, report };
    assert.equal(
      await connector
        .process(request, credential("wrong", source))
        .then((r) => r?.status),
      "REJECTED",
    );
    const first = await connector.process(request, credential(source, source));
    assert.equal(first?.status, "ACCEPTED");
    const replay = await connector.process(request, credential(source, source));
    assert.equal(replay?.status, "DUPLICATE");
    assert.equal(replay?.caseKey, first?.caseKey);
    const changed = { ...report, messageRef: undefined };
    assert.equal(
      (
        await connector.process(
          { ...request, report: changed },
          credential(source, source),
        )
      )?.status,
      "REJECTED",
    );
    assert.equal(
      (
        await connector.process(
          {
            ...request,
            report: { ...report, revision: "synthetic:revision:old" },
          },
          credential(source, source),
        )
      )?.status,
      "STALE",
    );
    assert.equal(
      syntheticConnectorRequestSchema.safeParse({
        ...request,
        report: { ...report, body: "forbidden" },
      }).success,
      false,
    );
    assert.equal(
      syntheticConnectorRequestSchema.safeParse({
        ...request,
        contractVersion: "2.0",
      }).success,
      false,
    );
    assert.equal(
      syntheticConnectorRequestSchema.safeParse({
        ...request,
        track: source === "normal-dm" ? "anonymous-chat" : "normal-dm",
      }).success,
      false,
    );
  }
  const community = {
    ...base,
    track: "community",
    report: {
      contractVersion: "1.0",
      sourceService: "community-service",
      sourceEventType: "community.report.submitted",
      sourceVersion: "1.0",
      occurredAt: "2026-12-18T00:00:00.000Z",
      eventRef: "synthetic:event:" + token,
      reportRef: "synthetic:community-report:" + token,
      communityRef: "synthetic:community:" + token,
    },
  };
  const communityFirst = await connector.process(
    community,
    credential("community-test", "community-service"),
  );
  assert.equal(communityFirst?.status, "ACCEPTED");
  assert.equal(
    (
      await connector.process(
        community,
        credential("community-test", "community-service"),
      )
    )?.caseKey,
    communityFirst?.caseKey,
  );
  assert.equal(
    await prisma.syntheticDecisionRecord.count({
      where: { caseKey: communityFirst!.caseKey! },
    }),
    0,
  );
  const unversioned = {
    ...base,
    track: "normal-dm",
    report: {
      contractVersion: "1.0",
      syntheticOnly: true,
      source: "normal-dm",
      reportRef: "synthetic:source-report:unversioned-" + token,
      scopeRef: localScopeFixtures["normal-dm"].scopeRef,
      messageRef: localScopeFixtures["normal-dm"].messageRef,
    },
  };
  const incomplete = await connector.process(
    unversioned,
    credential("normal-dm", "normal-dm"),
  );
  assert.equal(incomplete?.status, "INCOMPLETE_CONTEXT");
  assert.equal(
    await prisma.syntheticDecisionRecord.count({
      where: { caseKey: incomplete!.caseKey! },
    }),
    0,
  );
  const transport = moduleRef.get(SyntheticTransportReceipts);
  const receipt = {
    contractVersion: "1.0",
    syntheticOnly: true,
    operationRef: "synthetic:transport-operation:" + token,
    generation: 1,
    instanceRef: "synthetic:transport-instance:one",
    outcome: "DELIVERED",
  };
  await transport.registerFixture({
    operationRef: receipt.operationRef,
    generation: 1,
    owner: "chat",
    instances: [receipt.instanceRef],
  });
  const realtime = { ...base, track: "realtime", receipt };
  assert.equal(
    (await connector.process(realtime, credential("realtime-one", "realtime")))
      ?.status,
    "RECORDED",
  );
  assert.equal(
    (await connector.process(realtime, credential("realtime-one", "realtime")))
      ?.status,
    "DUPLICATE",
  );
  assert.equal(
    (
      await connector.process(
        { ...realtime, receipt: { ...receipt, generation: 2 } },
        credential("realtime-one", "realtime"),
      )
    )?.status,
    "STALE",
  );
  assert.equal(
    (
      await connector.process(
        { ...base, track: "auth-profile", operation: "CHECK_WORKLOAD" },
        credential("community-test", "community-service"),
      )
    )?.status,
    "ACCEPTED",
  );
  assert.equal(
    (
      await connector.process(
        { ...base, track: "auth-profile", operation: "CHECK_WORKLOAD" },
        credential("ungranted", "community-service"),
      )
    )?.status,
    "REJECTED",
  );

  const cases = moduleRef.get(CaseManagementService);
  const admin = {
    actorRef: "synthetic:actor:admin",
    role: "SYNTHETIC_ADMIN",
  } as const;
  const observer = {
    actorRef: "synthetic:actor:observer",
    role: "SYNTHETIC_OBSERVER",
  } as const;
  const caseKey = "synthetic:case:" + token;
  await cases.create({ caseKey, purpose: "TEST_ONLY" }, admin);
  await cases.addEvidenceReference(
    caseKey,
    {
      evidenceKey: "synthetic:evidence:" + token,
      referenceKind: "SOURCE_RECORD_REF",
      source: {
        sourceSystem: "synthetic-test",
        recordType: "synthetic:report:v1",
        localId: "synthetic:report:" + token,
      },
    },
    admin,
  );
  const limited = await cases.get(caseKey, observer);
  assert.equal(limited?.evidenceReferences.length, 0);
  assert.ok(
    !limited?.auditEvents.some((e) => e.action === "EVIDENCE_REFERENCE_ADDED"),
  );
  await assert.rejects(
    cases.readEvidenceReferences(caseKey, observer),
    /denied/i,
  );
  const evidence = await cases.readEvidenceReferences(caseKey, admin);
  assert.equal(evidence?.length, 1);
  assert.equal(evidence?.[0]?.source.revision, undefined);
  const audit = await prisma.syntheticCaseAuditEvent.findFirst({
    where: { caseKey, action: "EVIDENCE_REFERENCES_READ" },
  });
  assert.ok(audit);
  console.log(
    "Synthetic connector and case evidence access DB smoke passed: seven tracks, replay, scope, stale, redaction and audit.",
  );
} finally {
  await moduleRef.close();
}
