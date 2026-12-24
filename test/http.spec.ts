import assert from "node:assert/strict";
import { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { Test } from "@nestjs/testing";
import { requestCorrelationLogger } from "../src/common/request-logging.middleware.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import { AppModule } from "../src/app.module.js";
import { HealthController } from "../src/modules/health/health.controller.js";
import { HealthService } from "../src/modules/health/health.service.js";

let baseUrl: string;
let app: Awaited<ReturnType<typeof makeApp>>;

async function makeApp(ping: () => Promise<void>) {
  const moduleRef = await Test.createTestingModule({
    controllers: [HealthController],
    providers: [HealthService, { provide: PrismaService, useValue: { ping } }],
  }).compile();
  const testApp = moduleRef.createNestApplication({ logger: ["error"] });
  testApp.use(requestCorrelationLogger);
  await testApp.listen(0, "127.0.0.1");
  return testApp;
}

before(async () => {
  app = await makeApp(async () => undefined);
  const address = app.getHttpServer().address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await app.close();
});

test("GET /health/live returns liveness and echoes a valid correlation ID", async () => {
  const requestId = "123e4567-e89b-42d3-a456-426614174000";
  const response = await fetch(`${baseUrl}/health/live`, {
    headers: { "x-request-id": requestId },
  });
  assert.equal(response.status, 200, await response.clone().text());
  assert.equal(response.headers.get("x-request-id"), requestId);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("GET /health/ready returns 503 and a generic body when database is unavailable", async () => {
  const failingApp = await makeApp(async () => {
    throw new Error("connection credential must not leak");
  });
  try {
    const address = failingApp.getHttpServer().address() as AddressInfo;
    const response = await fetch(
      `http://127.0.0.1:${address.port}/health/ready`,
    );
    assert.equal(response.status, 503, await response.clone().text());
    assert.doesNotMatch(await response.text(), /credential/);
  } finally {
    await failingApp.close();
  }
});

test("case and evidence routes reject unauthenticated access and remain disabled by default", async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ ping: async () => undefined })
    .compile();
  const appWithApplicationModules = moduleRef.createNestApplication({
    logger: ["error"],
  });
  try {
    await appWithApplicationModules.listen(0, "127.0.0.1");
    const address = appWithApplicationModules
      .getHttpServer()
      .address() as AddressInfo;
    const response = await fetch(
      `http://127.0.0.1:${address.port}/synthetic/cases`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      },
    );
    assert.equal(response.status, 401);
    const evidenceResponse = await fetch(
      `http://127.0.0.1:${address.port}/synthetic/cases/synthetic:case:test`,
    );
    assert.equal(evidenceResponse.status, 401);
  } finally {
    await appWithApplicationModules.close();
  }
});
