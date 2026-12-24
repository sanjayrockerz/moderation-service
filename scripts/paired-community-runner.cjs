/* global require, module, process, URL, fetch, console */
/* eslint @typescript-eslint/no-require-imports: off */
// Synthetic-only bridge. Loads the actual Community writer and relay from a
// separately supplied checkout. No Kafka, Redis or production transport.
const assert = require("node:assert/strict");
const { createHash, randomUUID } = require("node:crypto");
const Module = require("node:module");
const path = require("node:path");
const fs = require("node:fs");

const root = process.env.COMMUNITY_REPO_PATH;
const database = new URL(process.env.DATABASE_URL || "");
if (
  process.env.NODE_ENV !== "test" ||
  !root ||
  !path.isAbsolute(root) ||
  database.protocol !== "postgresql:" ||
  database.hostname !== "127.0.0.1" ||
  database.username !== "community_test" ||
  database.search ||
  database.hash ||
  !/^\/community_[a-f0-9]{32}_validation$/.test(database.pathname) ||
  !/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(
    process.env.MODERATION_LOCAL_URL || "",
  ) ||
  !process.env.MODERATION_SERVICE_TOKEN ||
  !process.env.MODERATION_CASE_TOKEN
)
  throw new Error("Dedicated synthetic paired environment required");

// The Community checkout is outside this project's tsconfig. Compile its
// legacy Nest decorators explicitly when loading the source in this process.
const { transformSync } = require("esbuild");
const previousTsLoader = require.extensions[".ts"];
require.extensions[".ts"] = (module, filename) => {
  if (!path.resolve(filename).startsWith(path.resolve(root) + path.sep)) {
    if (previousTsLoader) return previousTsLoader(module, filename);
    throw new Error("Unexpected TypeScript source");
  }
  const source = transformSync(fs.readFileSync(filename, "utf8"), {
    loader: "ts",
    format: "cjs",
    target: "node24",
    tsconfigRaw: { compilerOptions: { experimentalDecorators: true } },
  }).code;
  module._compile(source, filename);
};

// Resolve shared source directly and fall back to the harness's installed
// dependencies when the Community checkout has no complete node_modules.
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (name, parent, ...rest) {
  if (name === "@community/shared-events")
    return path.join(root, "libs/shared-events/src/index.ts");
  try {
    return originalResolve.call(this, name, parent, ...rest);
  } catch (error) {
    if (!name.startsWith(".") && !name.startsWith("/") && !name.includes(":"))
      return originalResolve.call(this, name, module, ...rest);
    throw error;
  }
};

const source = (file) =>
  require(path.join(root, "apps/community-service/src", file));
const { PrismaService } = source("prisma/prisma.service.ts");
const { CommunityReportService } = source(
  "services/community-report.service.ts",
);
const { RelayService } = source("relay/relay.service.ts");
const { ReportReason } = source("prisma/generated-client.ts");
const prisma = new PrismaService();
const hash = (value) => createHash("sha256").update(value).digest("hex");
const uuid = (value) =>
  typeof value === "string" &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);

async function main() {
  const [identity] =
    await prisma.$queryRaw`SELECT current_database() AS database, current_user AS role`;
  assert.equal(identity.database, database.pathname.slice(1));
  assert.equal(identity.role, "community_test");
  const ownerId = randomUUID(),
    communityId = randomUUID(),
    reporterId = randomUUID();
  const secret = "synthetic-private-" + randomUUID();
  await prisma.user.create({
    data: {
      id: ownerId,
      email: ownerId + "@example.test",
      username: "test_" + ownerId.replace(/-/g, ""),
      passwordHash: "synthetic-test-only",
    },
  });
  await prisma.community.create({
    data: { id: communityId, name: "Synthetic test community", ownerId },
  });
  const service = new CommunityReportService(prisma);
  const report = await service.createReport({
    communityId,
    reporterId,
    reason: ReportReason.SPAM,
    text: secret,
    evidence: secret,
    idempotencyKey: "synthetic-paired-report",
  });
  const outbox = await prisma.outbox.findFirstOrThrow({
    where: { idempotencyKey: "community-report-submitted:" + report.id },
  });
  const responses = [];
  let crashAfterAcceptance = true;
  const transport = {
    async publishEnvelopeToKafka(event) {
      assert.equal(event.eventType, "community.report.submitted");
      assert.equal(event.version, "1.0");
      assert.equal(event.sourceService, "community-service");
      assert.equal(event.topic, "community.events");
      assert.ok(
        uuid(event.eventId) &&
          uuid(event.payload.reportId) &&
          uuid(event.payload.communityId),
      );
      assert.equal(event.payload.reportId, report.id);
      assert.equal(event.payload.communityId, communityId);
      const handoff = {
        contractVersion: "1.0",
        sourceService: "community-service",
        sourceEventType: event.eventType,
        sourceVersion: event.version,
        occurredAt: event.occurredAt,
        eventRef: "synthetic:event:" + hash(event.eventId),
        reportRef: "synthetic:community-report:" + hash(event.payload.reportId),
        communityRef: "synthetic:community:" + hash(event.payload.communityId),
      };
      const body = JSON.stringify({
        contractVersion: "1.0",
        handoff,
        assessmentFixture: "FINDING_PRESENT",
      });
      for (const excluded of [
        reporterId,
        secret,
        report.reason,
        report.priority,
        communityId,
        report.id,
      ])
        assert.ok(
          !body.includes(excluded),
          "Sensitive source field crossed boundary",
        );
      const response = await fetch(
        process.env.MODERATION_LOCAL_URL +
          "/internal/synthetic/community-reports/process",
        {
          method: "POST",
          headers: {
            authorization: "Bearer " + process.env.MODERATION_SERVICE_TOKEN,
            "content-type": "application/json",
          },
          body,
        },
      );
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.status, "PROCESSED");
      responses.push(result);
      if (crashAfterAcceptance) {
        crashAfterAcceptance = false;
        throw new Error("Synthetic crash after durable acceptance");
      }
    },
  };
  const relay = () =>
    new RelayService(
      prisma,
      transport,
      { get: () => undefined },
      {
        moveToPoison: async () => {
          throw new Error("Unexpected poison");
        },
      },
    );
  await relay().pollAndPublish(10);
  let row = await prisma.outbox.findUniqueOrThrow({ where: { id: outbox.id } });
  assert.equal(row.published, false);
  assert.equal(row.attempts, 1);
  assert.equal(row.lastError, "Community report publication unavailable");
  await prisma.outbox.update({
    where: { id: outbox.id },
    data: { nextAttemptAt: new Date(0) },
  });
  await relay().pollAndPublish(10);
  row = await prisma.outbox.findUniqueOrThrow({ where: { id: outbox.id } });
  assert.equal(row.published, true);
  assert.equal(responses.length, 2);
  assert.equal(responses[0].decisionId, responses[1].decisionId);
  assert.equal(responses[0].caseKey, responses[1].caseKey);
  assert.equal(responses[1].replayed, true);
  await Promise.all([
    transport.publishEnvelopeToKafka(outbox.payload),
    transport.publishEnvelopeToKafka(outbox.payload),
  ]);
  assert.ok(
    responses.every((result) => result.caseKey === responses[0].caseKey),
  );
  const eventRef = "synthetic:event:" + hash(outbox.payload.eventId);
  const status = await fetch(
    process.env.MODERATION_LOCAL_URL +
      "/synthetic/cases/community-reports/" +
      encodeURIComponent(eventRef) +
      "/status",
    {
      headers: { authorization: "Bearer " + process.env.MODERATION_CASE_TOKEN },
    },
  );
  assert.equal(status.status, 200);
  const reconciliation = await status.json();
  assert.equal(reconciliation.status, "ACCEPTED");
  assert.equal(reconciliation.caseKey, responses[0].caseKey);
  console.log(
    "Paired synthetic producer/relay: durable replay, concurrent duplicate and reconciliation passed",
  );
}
main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
