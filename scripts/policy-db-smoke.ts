import assert from "node:assert/strict";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

const connectionString = assertDisposableDatabaseUrl(process.env.DATABASE_URL);

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 5_000,
    options: "-c timezone=UTC",
    max: 2,
  }),
});
const key = "phase1.test-only.persistence-smoke";

try {
  await prisma.$connect();
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.policyDefinition.findUnique({
      where: { key },
      include: { versions: { include: { state: true } }, auditEvents: true },
    });
    if (existing) return existing;

    return tx.policyDefinition.create({
      data: {
        key,
        versions: {
          create: {
            version: 1,
            layer: "L2_DOMAIN_GOVERNANCE",
            priority: 0,
            scope: { subjectKinds: ["CONTENT"] },
            document: {
              schemaVersion: "v1",
              content: { sample: "inert-test-only" },
            },
            state: { create: { status: "DRAFT" } },
            auditEvents: {
              create: {
                action: "VERSION_CREATED",
                actorRef: "synthetic:phase1-db-smoke",
                toStatus: "DRAFT",
                reason: "synthetic persistence smoke",
              },
            },
          },
        },
        auditEvents: {
          create: {
            action: "POLICY_CREATED",
            actorRef: "synthetic:phase1-db-smoke",
            reason: "synthetic persistence smoke",
          },
        },
      },
      include: { versions: { include: { state: true } }, auditEvents: true },
    });
  });

  assert.equal(result.versions.length, 1);
  assert.equal(result.versions[0]?.version, 1);
  assert.equal(result.versions[0]?.state?.status, "DRAFT");
  assert.equal(result.auditEvents.length, 2);

  const versionId = result.versions[0]!.id;
  const auditId = result.auditEvents[0]!.id;
  await assert.rejects(
    prisma.$executeRaw`UPDATE policy_version SET priority = priority + 1 WHERE id = ${versionId}::uuid`,
    /immutable/i,
  );
  await assert.rejects(
    prisma.$executeRaw`UPDATE policy_audit_event SET reason = 'changed' WHERE id = ${auditId}::uuid`,
    /immutable/i,
  );

  const verified = await prisma.policyVersion.findUnique({
    where: { id: versionId },
    include: { state: true, auditEvents: true },
  });
  assert.equal(verified?.priority, 0);
  assert.equal(verified?.state?.status, "DRAFT");
  assert.equal(verified?.auditEvents.length, 1);

  await assert.rejects(
    prisma.$transaction(async (tx) =>
      tx.policyVersionState.update({
        where: { policyVersionId: versionId },
        data: { status: "DRAFT", revision: { increment: 1 } },
      }),
    ),
    /transition.*not allowed/i,
  );

  await assert.rejects(
    prisma.$transaction((tx) =>
      tx.policyDefinition.create({
        data: {
          key: "phase1.test-only.active-index-smoke",
          versions: {
            create: [1, 2].map((version) => ({
              version,
              layer: "L2_DOMAIN_GOVERNANCE",
              priority: 0,
              scope: {},
              document: { schemaVersion: "v1", content: {} },
              state: { create: { status: "ACTIVE" } },
            })),
          },
        },
      }),
    ),
    /unique|duplicate/i,
  );
  assert.equal(
    await prisma.policyDefinition.findUnique({
      where: { key: "phase1.test-only.active-index-smoke" },
    }),
    null,
  );
  console.log(
    "Policy DB smoke passed: synthetic draft/audit persisted; immutable rows, lifecycle transition guard, and single-active constraint verified.",
  );
} finally {
  await prisma.$disconnect();
}
