import assert from "node:assert/strict";
import test from "node:test";
import { HealthService } from "../src/modules/health/health.service.js";
import type { PrismaService } from "../src/infrastructure/database/prisma.service.js";

test("liveness does not depend on database availability", () => {
  const service = new HealthService({
    ping: async () => {
      throw new Error("offline");
    },
  } as unknown as PrismaService);
  assert.deepEqual(service.liveness(), { status: "ok" });
});

test("readiness succeeds after a database ping", async () => {
  const service = new HealthService({
    ping: async () => undefined,
  } as unknown as PrismaService);
  assert.deepEqual(await service.assertReady(), { status: "ok" });
});

test("readiness hides database error details when dependency is unavailable", async () => {
  const service = new HealthService({
    ping: async () => {
      throw new Error("secret connection detail");
    },
  } as unknown as PrismaService);
  await assert.rejects(
    service.assertReady(),
    (error: unknown) =>
      error instanceof Error &&
      error.message === "not_ready" &&
      !error.message.includes("secret connection detail"),
  );
});
