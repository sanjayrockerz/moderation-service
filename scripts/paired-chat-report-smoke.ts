import assert from "node:assert/strict";
import "dotenv/config";
import { createHash, generateKeyPairSync, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import type { AddressInfo } from "node:net";
import { Pool } from "pg";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module.js";
import { validateEnvironment } from "../src/config/environment.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";
import {
  localScopeFixtures,
  type ReportSource,
} from "../src/modules/local-integrations/source-report.contract.js";

const moderationUrl = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const chatUrl = new URL(process.env.CHAT_FIXTURE_DATABASE_URL ?? "");
const modUrl = new URL(moderationUrl);
if (
  chatUrl.protocol !== "postgresql:" ||
  chatUrl.hostname !== "127.0.0.1" ||
  chatUrl.port !== modUrl.port ||
  chatUrl.username !== "chat_fixture_app" ||
  !/^chat_fixture_[a-f0-9]{32}_test$/.test(chatUrl.pathname.slice(1)) ||
  chatUrl.search ||
  chatUrl.hash ||
  !process.env.CHAT_SOURCE_ROOT
) {
  throw new Error(
    "Explicit isolated Chat fixture database and read-only checkout required",
  );
}
const pool = new Pool({ connectionString: chatUrl.toString() });
const require = createRequire(import.meta.url);
type ChatReport = {
  id: string;
  targetMessageId?: string;
  reporterId: string;
  reasonText?: string;
};
type ChatService = {
  fileReport(input: {
    reporterId: string;
    reportType: string;
    targetMessageId: string;
    reasonCategory: string;
    reasonText: string;
  }): Promise<{ report: ChatReport }>;
};
const loader = require("./chat-source-fixture-loader.mjs") as {
  loadChatReports(
    root: string,
    pool: Pool,
  ): {
    service: ChatService;
    dto: {
      ReportType: { MESSAGE: string };
      ReportReasonCategory: { OTHER: string };
    };
  };
};
const chat = loader.loadChatReports(process.env.CHAT_SOURCE_ROOT, pool);
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const settings = validateEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: moderationUrl,
  SYNTHETIC_CASES_ENABLED: "true",
  SYNTHETIC_WORKFLOW_ENABLED: "true",
  LOCAL_SYNTHETIC_ADMIN_TOKEN: "synthetic-local-test-token-000000000000",
  SERVICE_AUTH_PUBLIC_KEY_PEM: keys.publicKey
    .export({ type: "spki", format: "pem" })
    .toString(),
  SERVICE_AUTH_ISSUER: "local-fixture",
  SERVICE_AUTH_AUDIENCE: "moderation-local",
  SERVICE_AUTH_GRANTS_JSON: JSON.stringify([
    {
      subject: "dm-service",
      operations: ["PROCESS_DM_REPORT"],
      sources: ["normal-dm"],
    },
    {
      subject: "group-service",
      operations: ["PROCESS_GROUP_REPORT"],
      sources: ["normal-group-chat"],
    },
  ]),
});
const authRoot = process.env.COMMUNITY_AUTH_SOURCE_ROOT;
if (!authRoot) throw new Error("Read-only shared Auth source required");
const authFile = "libs/auth/src/services/service-token-signer.ts";
const authHead = execFileSync("git", ["-C", authRoot, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
if (authHead !== "bc70dbc91aff4996438135690c1727c76354951a")
  throw new Error("Unexpected Auth source revision");
execFileSync(
  "git",
  ["-C", authRoot, "diff", "--exit-code", "HEAD", "--", authFile],
  { stdio: "pipe" },
);
const auth = (await import(pathToFileURL(join(authRoot, authFile)).href)) as {
  signServiceToken(config: {
    serviceName: string;
    issuer: string;
    audience: string;
    scope: string;
    keyId: string;
    privateKey: string;
    lifetimeSeconds: number;
  }): string;
};
function token(source: ReportSource) {
  const sub = source === "normal-dm" ? "dm-service" : "group-service";
  return (
    "Bearer " +
    auth.signServiceToken({
      serviceName: sub,
      issuer: "local-fixture",
      audience: "moderation-local",
      scope: "moderation:" + source + ":report",
      keyId: "local",
      lifetimeSeconds: 60,
      privateKey: keys.privateKey
        .export({ type: "pkcs8", format: "pem" })
        .toString(),
    })
  );
}
async function main() {
  const identity = (
    await pool.query("SELECT current_database() AS db,current_user AS role")
  ).rows[0];
  assert.equal(identity.db, chatUrl.pathname.slice(1));
  assert.equal(identity.role, "chat_fixture_app");
  const existing = (
    await pool.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public'",
    )
  ).rows;
  assert.equal(existing.length, 0, "Chat fixture database must be empty");
  await pool.query(`
    CREATE TYPE "ReportType" AS ENUM ('MESSAGE','USER','CONVERSATION');
    CREATE TYPE "ReportReasonCategory" AS ENUM ('OTHER');
    CREATE TYPE "ReportStatus" AS ENUM ('OPEN');
    CREATE TABLE users (id text PRIMARY KEY,username text NOT NULL);
    CREATE TABLE conversations (id text PRIMARY KEY,name text,type text NOT NULL);
    CREATE TABLE conversation_users (conversation_id text,user_id text,is_active boolean NOT NULL);
    CREATE TABLE messages (id text PRIMARY KEY,body text,sender_id text,conversation_id text,created_at timestamptz NOT NULL);
    CREATE TABLE attachments (message_id text,mime_type text);
    CREATE TABLE reports (
      id text PRIMARY KEY,reporter_id text,report_type "ReportType",target_message_id text,
      target_user_id text,target_conversation_id text,reason_category "ReportReasonCategory",
      reason_text text,context_snapshot jsonb,status "ReportStatus",created_at timestamptz,updated_at timestamptz
    );
  `);
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ConfigService)
    .useValue(new ConfigService(settings))
    .compile();
  const app = module.createNestApplication({ logger: false });
  await app.listen(0, "127.0.0.1");
  try {
    const prisma = app.get(PrismaService);
    const modIdentity = await prisma.$queryRaw<
      Array<{ db: string; role: string }>
    >`SELECT current_database() AS db,current_user AS role`;
    assert.equal(modIdentity[0]?.db, modUrl.pathname.slice(1));
    assert.equal(modIdentity[0]?.role, "moderation_app");
    const base =
      "http://127.0.0.1:" + (app.getHttpServer().address() as AddressInfo).port;
    const run = randomUUID();
    const reporter = "fixture-reporter-" + run;
    const peer = "fixture-peer-" + run;
    const stranger = "fixture-stranger-" + run;
    await pool.query(
      "INSERT INTO users VALUES ($1,'fixture-reporter'),($2,'fixture-peer'),($3,'fixture-stranger')",
      [reporter, peer, stranger],
    );
    for (const source of ["normal-dm", "normal-group-chat"] as const) {
      const conversation = "fixture-conversation-" + source + "-" + run;
      const message = "fixture-message-" + source + "-" + run;
      await pool.query("INSERT INTO conversations VALUES ($1,'fixture', $2)", [
        conversation,
        source === "normal-dm" ? "DIRECT_MESSAGE" : "GROUP_CHAT",
      ]);
      await pool.query(
        "INSERT INTO conversation_users VALUES ($1,$2,true),($1,$3,true)",
        [conversation, reporter, peer],
      );
      await pool.query(
        "INSERT INTO messages VALUES ($1,'PRIVATE_FIXTURE_BODY',$2,$3,now())",
        [message, peer, conversation],
      );
      const input = {
        reporterId: reporter,
        reportType: chat.dto.ReportType.MESSAGE,
        targetMessageId: message,
        reasonCategory: chat.dto.ReportReasonCategory.OTHER,
        reasonText: "PRIVATE_FIXTURE_REASON",
      };
      await assert.rejects(
        chat.service.fileReport({ ...input, reporterId: stranger }),
        { status: 403 },
      );
      const { report } = await chat.service.fileReport(input);
      await assert.rejects(chat.service.fileReport(input), { status: 409 });
      // Source-side projection uses the authorized source lookup, never the report body or reporter.
      const found = (
        await pool.query(
          "SELECT c.type FROM messages m JOIN conversations c ON c.id=m.conversation_id WHERE m.id=$1",
          [report.targetMessageId],
        )
      ).rows[0];
      assert.equal(
        found.type,
        source === "normal-dm" ? "DIRECT_MESSAGE" : "GROUP_CHAT",
      );
      const fixture = localScopeFixtures[source];
      const handoff = {
        contractVersion: "1.0",
        syntheticOnly: true,
        source,
        reportRef:
          "synthetic:source-report:" +
          createHash("sha256").update(report.id).digest("hex").slice(0, 32),
        scopeRef: fixture.scopeRef,
        messageRef: fixture.messageRef,
      };
      const send = async () => {
        const res = await fetch(
          base + "/internal/synthetic/source-reports/" + source + "/process",
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              authorization: token(source),
            },
            body: JSON.stringify(handoff),
          },
        );
        assert.equal(res.status, 201);
        return (await res.json()) as { status: string; caseKey: string };
      };
      const first = await send();
      assert.equal(first.status, "INCOMPLETE_CONTEXT"); // No report-time revision is emitted by this producer.
      const replay = await send();
      assert.equal(replay.caseKey, first.caseKey);
      const row = await prisma.syntheticLocalSourceInbox.findUniqueOrThrow({
        where: { source_reportRef: { source, reportRef: handoff.reportRef } },
      });
      const stored = JSON.stringify(row);
      for (const forbidden of [
        reporter,
        peer,
        message,
        conversation,
        "PRIVATE_FIXTURE_BODY",
        "PRIVATE_FIXTURE_REASON",
      ])
        assert.ok(!stored.includes(forbidden));
      assert.equal(row.sourceRevision, null);
    }
    console.log(
      "PASS actual Chat normal report service/repository + disposable SQL fixture + Moderation inbox; no source outbox or report-time revision",
    );
  } finally {
    await app.close();
  }
}
try {
  await main();
} finally {
  await pool.end();
}
