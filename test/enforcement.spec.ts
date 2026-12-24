import assert from "node:assert/strict";
import test from "node:test";
import {
  EnforcementAuthorizationDeniedError,
  SyntheticAdapterRegistry,
  ScriptedSyntheticDomainAdapter,
} from "../src/modules/enforcement/application/enforcement-ports.js";
import {
  EnforcementService,
  withSyntheticAdapterDeadline,
} from "../src/modules/enforcement/application/enforcement.service.js";
import type { EnforcementRepository } from "../src/modules/enforcement/application/enforcement.repository.js";
import {
  assertEnforcementTransition,
  syntheticEnforcementOperationCreateSchema,
} from "../src/modules/enforcement/domain/operation.js";

const fixture = {
  idempotencyKey: "synthetic:enforcement:unit-1",
  domain: "CHAT_TEST",
  action: "RECORD_CHAT_REVIEW_MARKER",
  scope: "MESSAGE_REFERENCE",
  targetReference: "synthetic:chat-message:unit-1",
  decisionReference: "synthetic:decision:unit-1",
  policyVersionReference: "synthetic:policy-version:unit-1",
  expectedGeneration: 1,
} as const;

test("an unresponsive synthetic adapter times out without a success receipt", async () => {
  await assert.rejects(
    withSyntheticAdapterDeadline(new Promise(() => {})),
    /timeout/,
  );
});

test("typed operation rejects non-synthetic references and mismatched domain actions", () => {
  assert.equal(
    syntheticEnforcementOperationCreateSchema.parse(fixture).domain,
    "CHAT_TEST",
  );
  assert.throws(() =>
    syntheticEnforcementOperationCreateSchema.parse({
      ...fixture,
      targetReference: "message-1",
    }),
  );
  assert.throws(() =>
    syntheticEnforcementOperationCreateSchema.parse({
      ...fixture,
      domain: "COMMUNITY_TEST",
    }),
  );
});

test("terminal transitions are rejected", () => {
  assert.throws(() => assertEnforcementTransition("APPLIED", "IN_PROGRESS"));
  assert.doesNotThrow(() =>
    assertEnforcementTransition("PENDING", "IN_PROGRESS"),
  );
  assert.throws(() => assertEnforcementTransition("FAILED", "APPLIED"));
  assert.doesNotThrow(() =>
    assertEnforcementTransition("FAILED", "IN_PROGRESS"),
  );
});

test("access is denied by default before any operation or adapter is touched", async () => {
  let adapterCalls = 0;
  const repository = {
    recordAuthorizationDenial: async () => {},
  } as unknown as EnforcementRepository;
  const service = new EnforcementService(
    repository,
    {
      authorize: async () => {
        throw new EnforcementAuthorizationDeniedError();
      },
    },
    { isEnabled: () => true },
    {
      forDomain: () => {
        adapterCalls++;
        throw new Error("must not be called");
      },
    },
  );
  await assert.rejects(service.execute(fixture.idempotencyKey), /denied/i);
  assert.equal(adapterCalls, 0);
});

test("disabled execution gate prevents adapter access", async () => {
  let adapterCalls = 0;
  const repository = {
    getForAdapter: async () => ({
      ...fixture,
      status: "PENDING",
      attemptCount: 0,
    }),
  } as unknown as EnforcementRepository;
  const service = new EnforcementService(
    repository,
    { authorize: async () => ({ actorReference: "synthetic:actor:test" }) },
    { isEnabled: () => false },
    {
      forDomain: () => {
        adapterCalls++;
        throw new Error("must not be called");
      },
    },
  );
  await assert.rejects(service.execute(fixture.idempotencyKey), /disabled/i);
  assert.equal(adapterCalls, 0);
});

test("registry admits only one adapter per synthetic domain", () => {
  const adapter = new ScriptedSyntheticDomainAdapter(
    "CHAT_TEST",
    "chat-review",
  );
  assert.equal(
    new SyntheticAdapterRegistry([adapter]).forDomain("CHAT_TEST"),
    adapter,
  );
  assert.throws(
    () => new SyntheticAdapterRegistry([adapter, adapter]),
    /already registered/,
  );
});
