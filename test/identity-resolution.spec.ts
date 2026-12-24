import assert from "node:assert/strict";
import test from "node:test";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module.js";
import { IdentityResolutionService } from "../src/modules/identity/application/identity-resolution.js";
import {
  IDENTITY_ACCESS_AUDIT,
  IDENTITY_RESOLUTION_AUTHORIZATION,
  IDENTITY_RESOLVER,
} from "../src/modules/identity/application/identity-resolution.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";

const request = {
  contractVersion: "1.0",
  requestRef: "synthetic:identity-request:review-001",
  purposeRef: "purpose:case-review",
  sourceSystem: "community-service",
  subjectRef: {
    sourceSystem: "community-service",
    pseudonymRef: `opaque:community-service:${"a".repeat(48)}`,
  },
};
const callerRef = `principal:${"b".repeat(48)}`;

test("application composition denies identity resolution and audits before any resolver call", async () => {
  const auditEvents: unknown[] = [];
  let resolverCalls = 0;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ ping: async () => undefined })
    .overrideProvider(IDENTITY_ACCESS_AUDIT)
    .useValue({ append: async (event: unknown) => auditEvents.push(event) })
    .overrideProvider(IDENTITY_RESOLVER)
    .useValue({
      resolve: async () => {
        resolverCalls += 1;
        return {
          status: "RESOLVED",
          sourceSystem: request.sourceSystem,
          pseudonymRef: `opaque:community-service:${"c".repeat(48)}`,
        };
      },
    })
    .compile();

  try {
    const service = moduleRef.get(IdentityResolutionService);
    const result = await service.resolve(request, callerRef);
    assert.deepEqual(result, { status: "DENIED", syntheticOnly: true });
    assert.equal(resolverCalls, 0);
    assert.deepEqual(auditEvents, [
      {
        requestRef: request.requestRef,
        sourceSystem: request.sourceSystem,
        purposeRef: request.purposeRef,
        outcome: "DENIED",
      },
    ]);
    assert.equal(JSON.stringify(auditEvents).includes(callerRef), false);
    assert.equal(
      JSON.stringify(auditEvents).includes(request.subjectRef.pseudonymRef),
      false,
    );
  } finally {
    await moduleRef.close();
  }
});

test("authorized synthetic resolution requires a successful audit before and after resolver access", async () => {
  const auditOutcomes: string[] = [];
  let resolverSawAuthorizationAudit = false;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ ping: async () => undefined })
    .overrideProvider(IDENTITY_RESOLUTION_AUTHORIZATION)
    .useValue({ authorize: async () => true })
    .overrideProvider(IDENTITY_ACCESS_AUDIT)
    .useValue({
      append: async (event: { outcome: string }) =>
        auditOutcomes.push(event.outcome),
    })
    .overrideProvider(IDENTITY_RESOLVER)
    .useValue({
      resolve: async () => {
        resolverSawAuthorizationAudit = auditOutcomes.includes("AUTHORIZED");
        return {
          status: "RESOLVED",
          sourceSystem: request.sourceSystem,
          pseudonymRef: `opaque:community-service:${"c".repeat(48)}`,
        };
      },
    })
    .compile();

  try {
    const service = moduleRef.get(IdentityResolutionService);
    const result = await service.resolve(request, callerRef);
    assert.deepEqual(result, {
      status: "RESOLVED",
      sourceSystem: request.sourceSystem,
      pseudonymRef: `opaque:community-service:${"c".repeat(48)}`,
      syntheticOnly: true,
    });
    assert.equal(resolverSawAuthorizationAudit, true);
    assert.deepEqual(auditOutcomes, ["AUTHORIZED", "RESOLVED"]);
  } finally {
    await moduleRef.close();
  }
});

test("audit failure prevents resolver access and returns a safe outcome", async () => {
  let resolverCalls = 0;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ ping: async () => undefined })
    .overrideProvider(IDENTITY_RESOLUTION_AUTHORIZATION)
    .useValue({ authorize: async () => true })
    .overrideProvider(IDENTITY_ACCESS_AUDIT)
    .useValue({
      append: async () => {
        throw new Error("private audit failure");
      },
    })
    .overrideProvider(IDENTITY_RESOLVER)
    .useValue({
      resolve: async () => {
        resolverCalls += 1;
        return {};
      },
    })
    .compile();

  try {
    const service = moduleRef.get(IdentityResolutionService);
    assert.deepEqual(await service.resolve(request, callerRef), {
      status: "AUDIT_UNAVAILABLE",
      syntheticOnly: true,
    });
    assert.equal(resolverCalls, 0);
  } finally {
    await moduleRef.close();
  }
});

test("resolver mismatches and extra identity fields are reduced to unavailable", async () => {
  const auditEvents: { outcome: string }[] = [];
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ ping: async () => undefined })
    .overrideProvider(IDENTITY_RESOLUTION_AUTHORIZATION)
    .useValue({ authorize: async () => true })
    .overrideProvider(IDENTITY_ACCESS_AUDIT)
    .useValue({
      append: async (event: { outcome: string }) => auditEvents.push(event),
    })
    .overrideProvider(IDENTITY_RESOLVER)
    .useValue({
      resolve: async () => ({
        status: "RESOLVED",
        sourceSystem: "auth-service",
        pseudonymRef: `opaque:auth-service:${"c".repeat(48)}`,
        email: "must-not-escape@example.invalid",
      }),
    })
    .compile();

  try {
    const service = moduleRef.get(IdentityResolutionService);
    assert.deepEqual(await service.resolve(request, callerRef), {
      status: "UNAVAILABLE",
      syntheticOnly: true,
    });
    assert.deepEqual(
      auditEvents.map((event) => event.outcome),
      ["AUTHORIZED", "UNAVAILABLE"],
    );
    assert.equal(
      JSON.stringify(auditEvents).includes("example.invalid"),
      false,
    );
    assert.equal(
      JSON.stringify(auditEvents).includes(request.subjectRef.pseudonymRef),
      false,
    );
  } finally {
    await moduleRef.close();
  }
});

test("cross-source references and direct identity values are rejected before authorization", async () => {
  let authorizationCalls = 0;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ ping: async () => undefined })
    .overrideProvider(IDENTITY_RESOLUTION_AUTHORIZATION)
    .useValue({
      authorize: async () => {
        authorizationCalls += 1;
        return true;
      },
    })
    .compile();

  try {
    const service = moduleRef.get(IdentityResolutionService);
    await assert.rejects(
      service.resolve(
        {
          ...request,
          subjectRef: { ...request.subjectRef, sourceSystem: "auth-service" },
        },
        callerRef,
      ),
    );
    await assert.rejects(
      service.resolve(
        {
          ...request,
          subjectRef: {
            sourceSystem: "community-service",
            pseudonymRef: `opaque:auth-service:${"a".repeat(48)}`,
          },
        },
        callerRef,
      ),
    );
    await assert.rejects(
      service.resolve(
        {
          ...request,
          subjectRef: {
            sourceSystem: "community-service",
            pseudonymRef: "user-123",
          },
        },
        callerRef,
      ),
    );
    assert.equal(authorizationCalls, 0);
  } finally {
    await moduleRef.close();
  }
});
