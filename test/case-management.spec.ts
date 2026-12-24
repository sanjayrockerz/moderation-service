import assert from "node:assert/strict";
import test from "node:test";
import {
  ForbiddenException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  CaseAuthorizationDeniedError,
  UnconfiguredCaseAuthorization,
} from "../src/modules/cases/application/case-authorization.port.js";
import { CaseManagementService } from "../src/modules/cases/application/case-management.service.js";
import type { CaseRepository } from "../src/modules/cases/application/case.repository.js";

const caseInput = {
  caseKey: "synthetic:case:unit-test",
  purpose: "TEST_ONLY",
};

function createRepository(overrides: Partial<CaseRepository> = {}) {
  let denial: unknown[] | undefined;
  let transactions = 0;
  const repository: CaseRepository = {
    transaction: async () => {
      transactions += 1;
      throw new Error("unexpected transaction");
    },
    get: async () => null,
    recordAuthorizationDenial: async (...args) => {
      denial = args;
    },
    ...overrides,
  };
  return {
    repository,
    get denial() {
      return denial;
    },
    get transactions() {
      return transactions;
    },
  };
}

test("unconfigured authorization denies access and persists a non-attributed audit request", async () => {
  const state = createRepository();
  const service = new CaseManagementService(
    state.repository,
    new UnconfiguredCaseAuthorization(),
    { isEnabled: () => true, canRecordSyntheticAudit: () => true },
  );
  await assert.rejects(
    service.create(caseInput),
    (error: unknown) => error instanceof ForbiddenException,
  );
  assert.deepEqual(state.denial, ["synthetic:case:unit-test", "CREATE_CASE"]);
  assert.equal(state.transactions, 0);
});

test("disabled feature gate fails closed and records denial", async () => {
  const state = createRepository();
  const service = new CaseManagementService(
    state.repository,
    { authorize: async () => ({ actorRef: "synthetic:actor" }) },
    { isEnabled: () => false, canRecordSyntheticAudit: () => true },
  );
  await assert.rejects(
    service.get(caseInput.caseKey),
    (error: unknown) => error instanceof ForbiddenException,
  );
  assert.deepEqual(state.denial, ["synthetic:case:unit-test", "READ_CASE"]);
});

test("authorization audit failure prevents access and returns unavailable", async () => {
  const state = createRepository({
    recordAuthorizationDenial: async () => {
      throw new Error("synthetic database failure");
    },
  });
  const service = new CaseManagementService(
    state.repository,
    {
      authorize: async () => {
        throw new CaseAuthorizationDeniedError();
      },
    },
    { isEnabled: () => true, canRecordSyntheticAudit: () => true },
  );
  await assert.rejects(
    service.create(caseInput),
    (error: unknown) => error instanceof ServiceUnavailableException,
  );
  assert.equal(state.transactions, 0);
});

test("invalid input is rejected before authorization or persistence", async () => {
  let authorizationCalls = 0;
  const state = createRepository();
  const service = new CaseManagementService(
    state.repository,
    {
      authorize: async () => {
        authorizationCalls += 1;
        return { actorRef: "synthetic:actor" };
      },
    },
    { isEnabled: () => true, canRecordSyntheticAudit: () => true },
  );
  await assert.rejects(service.create({ caseKey: "prod:case" }));
  assert.equal(authorizationCalls, 0);
  assert.equal(state.denial, undefined);
  assert.equal(state.transactions, 0);
});

test("production cannot write synthetic data or denial audit rows", async () => {
  const state = createRepository();
  const service = new CaseManagementService(
    state.repository,
    new UnconfiguredCaseAuthorization(),
    {
      isEnabled: () => false,
      canRecordSyntheticAudit: () => false,
    },
  );
  await assert.rejects(
    service.create(caseInput),
    (error: unknown) => error instanceof ForbiddenException,
  );
  assert.equal(state.denial, undefined);
  assert.equal(state.transactions, 0);
});
