import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import "dotenv/config";
import { ConfigService } from "@nestjs/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { SyntheticRolloutService } from "../src/modules/shadow/application/synthetic-rollout.service.js";
import { PrismaSyntheticRolloutRepository } from "../src/modules/shadow/infrastructure/prisma-synthetic-rollout.repository.js";
import { SyntheticRolloutError } from "../src/modules/shadow/domain/synthetic-rollout.js";
import { PrismaSyntheticIdentityAudit } from "../src/modules/identity/infrastructure/prisma-synthetic-identity-audit.js";
import { IdentityResolutionService } from "../src/modules/identity/application/identity-resolution.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

const connectionString = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const connect = () =>
  new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      connectionTimeoutMillis: 5000,
      max: 4,
    }),
  });
let prisma = connect();
const token = randomUUID().replaceAll("-", "");
const config = new ConfigService({
  NODE_ENV: "test",
  SYNTHETIC_WORKFLOW_ENABLED: true,
});
const makeRollout = () =>
  new SyntheticRolloutService(
    config,
    new PrismaSyntheticRolloutRepository(prisma as never),
  );
const rehearsalRef = `synthetic:rollout:${token}`;
const request = (
  action: "START_SHADOW" | "SIMULATE_TRANSFER" | "ROLLBACK",
  name: string,
  expectedRevision: number,
) => ({
  rehearsalRef,
  requestRef: `synthetic:rollout-request:${name}-${token}`,
  expectedRevision,
  action,
});
try {
  await prisma.$connect();
  let rollout = makeRollout();
  const start = request("START_SHADOW", "start", 0);
  const failedRehearsal = `synthetic:rollout:failure-${token}`;
  await rollout.execute({ ...start, rehearsalRef: failedRehearsal });
  await rollout.execute({
    rehearsalRef: failedRehearsal,
    requestRef: `synthetic:rollout-request:failure-${token}`,
    expectedRevision: 1,
    action: "OBSERVE",
    legacy: "NO_MATCH",
    candidate: "TIMEOUT",
  });
  await assert.rejects(
    rollout.execute({
      ...request("SIMULATE_TRANSFER", "blocked", 2),
      rehearsalRef: failedRehearsal,
    }),
    /NOT_READY/,
  );
  const observation = await prisma.syntheticRolloutEvent.findFirstOrThrow({
    where: { rehearsalRef: failedRehearsal, action: "OBSERVE" },
  });
  assert.equal(observation.candidateOutcome, "TIMEOUT");
  assert.equal(observation.legacyOutcome, "NO_MATCH");
  const results = await Promise.all([
    rollout.execute(start),
    rollout.execute(start),
  ]);
  assert.deepEqual(results[0], results[1]);
  assert.equal(
    await prisma.syntheticRolloutEvent.count({ where: { rehearsalRef } }),
    1,
  );
  await assert.rejects(
    rollout.execute({ ...start, expectedRevision: 1 }),
    (e: unknown) => e instanceof SyntheticRolloutError && e.code === "CONFLICT",
  );
  await assert.rejects(
    rollout.execute(request("SIMULATE_TRANSFER", "early", 1)),
    /NOT_READY/,
  );
  await rollout.execute({
    rehearsalRef,
    requestRef: `synthetic:rollout-request:observe-${token}`,
    expectedRevision: 1,
    action: "OBSERVE",
    legacy: "NO_MATCH",
    candidate: "NO_MATCH",
  });
  await assert.rejects(
    rollout.execute(request("ROLLBACK", "stale", 1)),
    /STALE/,
  );
  assert.equal(
    (await rollout.execute(request("SIMULATE_TRANSFER", "transfer", 2))).phase,
    "SIMULATED_MODERATION",
  );
  assert.equal(
    (await rollout.execute(request("ROLLBACK", "rollback", 3))).phase,
    "SOURCE",
  );
  await prisma.$disconnect();
  prisma = connect();
  rollout = makeRollout();
  assert.deepEqual(await rollout.execute(start), results[0]);
  assert.equal(
    (
      await prisma.syntheticRolloutRehearsal.findUniqueOrThrow({
        where: { ref: rehearsalRef },
      })
    ).revision,
    4,
  );
  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_rollout_event SET action = 'ROLLBACK' WHERE rehearsal_ref = ${rehearsalRef}`,
  );

  const audit = new PrismaSyntheticIdentityAudit(prisma as never);
  const identityRequest = {
    contractVersion: "1.0",
    requestRef: `synthetic:identity-request:${token}`,
    purposeRef: "purpose:local-review",
    sourceSystem: "community-service",
    subjectRef: {
      sourceSystem: "community-service",
      pseudonymRef: `opaque:community-service:${"a".repeat(48)}`,
    },
  };
  let calls = 0;
  const identity = new IdentityResolutionService(
    { authorize: async () => true },
    {
      resolve: async () => {
        calls++;
        assert.equal(
          await prisma.syntheticIdentityAccessAudit.count({
            where: {
              requestRef: identityRequest.requestRef,
              outcome: "AUTHORIZED",
            },
          }),
          1,
        );
        return {
          status: "RESOLVED",
          sourceSystem: identityRequest.sourceSystem,
          pseudonymRef: identityRequest.subjectRef.pseudonymRef,
        };
      },
    },
    audit,
  );
  const caller = `principal:${"b".repeat(48)}`;
  assert.equal(
    (await identity.resolve(identityRequest, caller)).status,
    "RESOLVED",
  );
  assert.equal(calls, 1);
  const events = await prisma.syntheticIdentityAccessAudit.findMany({
    where: { requestRef: identityRequest.requestRef },
  });
  assert.deepEqual(events.map((e) => e.outcome).sort(), [
    "AUTHORIZED",
    "RESOLVED",
  ]);
  assert.equal(JSON.stringify(events).includes(caller), false);
  assert.equal(
    JSON.stringify(events).includes(identityRequest.subjectRef.pseudonymRef),
    false,
  );
  await assert.rejects(
    prisma.$executeRaw`DELETE FROM synthetic_identity_access_audit WHERE request_ref = ${identityRequest.requestRef}`,
  );
  const denied = new IdentityResolutionService(
    { authorize: async () => false },
    {
      resolve: async () => {
        calls++;
      },
    },
    audit,
  );
  assert.equal(
    (await denied.resolve(identityRequest, caller)).status,
    "DENIED",
  );
  const failedAudit = new IdentityResolutionService(
    { authorize: async () => true },
    {
      resolve: async () => {
        calls++;
      },
    },
    {
      append: async () => {
        throw new Error("unavailable");
      },
    },
  );
  assert.equal(
    (await failedAudit.resolve(identityRequest, caller)).status,
    "AUDIT_UNAVAILABLE",
  );
  assert.equal(calls, 1);
  console.log("Synthetic rollout and identity audit database smoke passed");
} finally {
  await prisma.$disconnect();
}
