import assert from "node:assert/strict";
import test from "node:test";
import { ForbiddenException } from "@nestjs/common";
import { PolicyManagementService } from "../src/modules/policy/application/policy-management.service.js";
import type { PolicyUnitOfWork } from "../src/modules/policy/application/policy.repository.js";
import type { PolicyRepository } from "../src/modules/policy/application/policy.repository.js";
import {
  LocalSyntheticPolicyAuthorization,
  UnconfiguredPolicyAuthorization,
} from "../src/modules/policy/application/policy-authorization.port.js";
import { ConfigService } from "@nestjs/config";
import type {
  PolicyActivationGate,
  PolicyAuthorizationPort,
} from "../src/modules/policy/application/policy-authorization.port.js";
import type { PolicyRecord } from "../src/modules/policy/application/policy.repository.js";

const versionInput = {
  layer: "L2_DOMAIN_GOVERNANCE",
  priority: 0,
  scope: {},
  document: { schemaVersion: "v1", content: { sample: "inert-test-only" } },
};

test("synthetic policy authority requires the local gate, scoped key and trusted role", async () => {
  const config = new ConfigService({
    NODE_ENV: "test",
    SYNTHETIC_POLICY_ADMIN_ENABLED: true,
  });
  const authorization = new LocalSyntheticPolicyAuthorization(config);
  const admin = {
    actorRef: "synthetic:local-admin",
    role: "SYNTHETIC_ADMIN",
  } as const;
  const observer = {
    actorRef: "synthetic:local-observer",
    role: "SYNTHETIC_OBSERVER",
  } as const;
  assert.deepEqual(
    await authorization.authorize(
      "CREATE_POLICY",
      "synthetic.test.example",
      admin,
    ),
    { actorRef: admin.actorRef },
  );
  assert.deepEqual(
    await authorization.authorize(
      "READ_POLICY",
      "synthetic.test.example",
      observer,
    ),
    { actorRef: observer.actorRef },
  );
  await assert.rejects(
    authorization.authorize(
      "CREATE_VERSION",
      "synthetic.test.example",
      observer,
    ),
    ForbiddenException,
  );
  await assert.rejects(
    authorization.authorize("CREATE_POLICY", "production.policy", admin),
    ForbiddenException,
  );
  await assert.rejects(
    authorization.authorize("READ_POLICY", "synthetic.test.example"),
    ForbiddenException,
  );
  config.set("NODE_ENV", "production");
  await assert.rejects(
    authorization.authorize("CREATE_POLICY", "synthetic.test.example", admin),
    ForbiddenException,
  );
});

test("unconfigured authorization denies policy writes", async () => {
  let transactions = 0;
  const repository = {
    transaction: async () => {
      transactions += 1;
      throw new Error("must not reach storage");
    },
    findByKey: async () => null,
  } as unknown as PolicyRepository;
  const service = new PolicyManagementService(
    repository,
    new UnconfiguredPolicyAuthorization(),
    { isEnabled: () => false },
  );
  await assert.rejects(
    service.createPolicy({ key: "test.policy", initialVersion: versionInput }),
    (error: unknown) => error instanceof ForbiddenException,
  );
  await assert.rejects(
    service.findByKey("test.policy"),
    (error: unknown) => error instanceof ForbiddenException,
  );
  assert.equal(transactions, 0);
});

test("activation remains gated before authorization and persistence", async () => {
  let authorizationCalls = 0;
  let transactions = 0;
  const authorization: PolicyAuthorizationPort = {
    authorize: async () => {
      authorizationCalls += 1;
      return { actorRef: "test-actor" };
    },
  };
  const repository = {
    transaction: async () => {
      transactions += 1;
      throw new Error("must not reach storage");
    },
    findByKey: async () => null,
  } as unknown as PolicyRepository;
  const service = new PolicyManagementService(repository, authorization, {
    isEnabled: () => false,
  });
  await assert.rejects(
    service.transitionVersionStatus("test.policy", 1, { nextStatus: "ACTIVE" }),
    (error: unknown) => error instanceof ForbiddenException,
  );
  assert.equal(authorizationCalls, 0);
  assert.equal(transactions, 0);
});

test("authorized policy creation records actor and reason in unit-of-work", async () => {
  const expected: PolicyRecord = {
    id: "synthetic-policy-id",
    key: "test.policy",
    createdAt: new Date("2026-12-13T00:00:00Z"),
    versions: [],
    auditEvents: [],
  };
  let captured: Parameters<PolicyUnitOfWork["createPolicy"]> | undefined;
  const unit: PolicyUnitOfWork = {
    lockAndRead: async () => expected,
    createPolicy: async (...args) => {
      captured = args;
      return expected;
    },
    createVersion: async () => expected,
    transitionVersionStatus: async () => expected,
  };
  const repository: PolicyRepository = {
    transaction: async (work) => work(unit),
    findByKey: async () => null,
  };
  const authorization: PolicyAuthorizationPort = {
    authorize: async () => ({ actorRef: "synthetic-test-actor" }),
  };
  const activation: PolicyActivationGate = { isEnabled: () => false };
  const result = await new PolicyManagementService(
    repository,
    authorization,
    activation,
  ).createPolicy({
    key: "test.policy",
    initialVersion: versionInput,
    reason: "synthetic audit test",
  });
  assert.equal(result, expected);
  assert.equal(captured?.[2].actorRef, "synthetic-test-actor");
  assert.equal(captured?.[2].reason, "synthetic audit test");
});
