import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import {
  SUPPORTED_CONTRACT_VERSIONS,
  assessmentContractSchema,
  domainExtensionSchema,
  supportedContractVersionSchema,
} from "../src/modules/domain-contracts/domain/contracts.js";
import { DomainExtensionRegistry } from "../src/modules/domain-contracts/domain/extension-registry.js";
import { planPolicyPrecedence } from "../src/modules/policy/domain/policy-precedence.js";
import {
  assertPolicyTransition,
  policyScopeSchema,
  policyVersionInputSchema,
} from "../src/modules/policy/domain/policy.js";

test("normalized assessment contracts validate identifiers and reject unknown shape", () => {
  const valid = {
    contractVersion: "1.0",
    assessmentId: "assessment-1",
    subject: {
      sourceSystem: "anonymous-chat",
      kind: "CONTENT",
      localId: "message:123",
      revision: "r1",
    },
    contexts: [],
    status: "PARTIAL",
    findings: [
      {
        categoryId: "category.example.test-only",
        outcome: "INDETERMINATE",
        source: {
          sourceSystem: "anonymous-chat",
          recordType: "message",
          localId: "message:123",
        },
      },
    ],
    assessedAt: "2026-12-13T00:00:00.000Z",
  };
  assert.equal(assessmentContractSchema.parse(valid).extensions.length, 0);
  assert.deepEqual(SUPPORTED_CONTRACT_VERSIONS, ["1.0"]);
  assert.equal(supportedContractVersionSchema.parse("1.0"), "1.0");
  assert.equal(supportedContractVersionSchema.safeParse("2.0").success, false);
  assert.deepEqual(
    assessmentContractSchema.parse(
      JSON.parse(JSON.stringify(valid)) as unknown,
    ),
    assessmentContractSchema.parse(valid),
  );
  assert.equal(
    assessmentContractSchema.safeParse({ ...valid, unexpected: true }).success,
    false,
  );
  assert.equal(
    assessmentContractSchema.safeParse({ ...valid, contractVersion: "2.0" })
      .success,
    false,
  );
  assert.equal(
    assessmentContractSchema.safeParse({
      ...valid,
      subject: { ...valid.subject, sourceSystem: "Not A Safe Id" },
    }).success,
    false,
  );
});

test("domain extension payloads require an explicit versioned validator", () => {
  const extension = domainExtensionSchema.parse({
    ownerSystem: "synthetic-test",
    namespace: "example.test",
    schemaVersion: "v1",
    payload: { sample: "inert-test-only" },
  });
  const registry = new DomainExtensionRegistry(["synthetic-test"]);
  assert.throws(() => registry.validate(extension), /No approved validator/);
  registry.register(
    "synthetic-test",
    "example.test",
    "v1",
    z.object({ sample: z.string() }).strict(),
  );
  assert.equal(registry.validate(extension).payload.sample, "inert-test-only");
  assert.throws(
    () =>
      registry.register("synthetic-test", "example.test", "v1", z.object({})),
    /already registered/,
  );
  const transformingRegistry = new DomainExtensionRegistry(["synthetic-test"]);
  transformingRegistry.register(
    "synthetic-test",
    "example.test",
    "v1",
    z.object({ sample: z.string() }).transform(() => ({ nested: new Date() })),
  );
  assert.throws(
    () => transformingRegistry.validate(extension),
    /remain a JSON object/,
  );
  const unapprovedOwnerRegistry = new DomainExtensionRegistry([]);
  assert.throws(
    () =>
      unapprovedOwnerRegistry.register(
        "synthetic-test",
        "example.test",
        "v1",
        z.object({ sample: z.string() }).strict(),
      ),
    /not allowlisted/,
  );
  assert.throws(
    () =>
      registry.validate({
        ...extension,
        ownerSystem: "community",
      }),
    /does not match its registration/,
  );
  const nestedRegistry = new DomainExtensionRegistry(["synthetic-test"]);
  nestedRegistry.register(
    "synthetic-test",
    "example.nested",
    "v1",
    z.object({ nested: z.object({ allowed: z.string() }).strict() }).strict(),
  );
  assert.throws(
    () =>
      nestedRegistry.validate({
        ownerSystem: "synthetic-test",
        namespace: "example.nested",
        schemaVersion: "v1",
        payload: { nested: { allowed: "ok", unexpected: "rejected" } },
      }),
    /invalid/,
  );
  assert.equal(
    policyVersionInputSchema.safeParse({
      layer: "L2_DOMAIN_GOVERNANCE",
      priority: 0,
      scope: { subjectKinds: ["CONTENT", "CONTENT"] },
      document: { schemaVersion: "v1", content: {} },
    }).success,
    false,
  );
});

test("domain extension envelope bounds serialized size and nesting depth", () => {
  const tooLarge = domainExtensionSchema.safeParse({
    ownerSystem: "synthetic-test",
    namespace: "example.test",
    schemaVersion: "v1",
    payload: { sample: "x".repeat(16_500) },
  });
  assert.equal(tooLarge.success, false);

  let nested: Record<string, unknown> = { value: "synthetic" };
  for (let index = 0; index < 14; index += 1) nested = { nested };
  const tooDeep = domainExtensionSchema.safeParse({
    ownerSystem: "synthetic-test",
    namespace: "example.test",
    schemaVersion: "v1",
    payload: nested,
  });
  assert.equal(tooDeep.success, false);
});

test("scope is explicit and equal-ranked precedence remains a conflict group", () => {
  const context = {
    serviceId: "anonymous-chat" as const,
    subjectKind: "CONTENT" as const,
  };
  const candidates = [
    {
      policyId: "one",
      policyKey: "sample.one",
      version: 1,
      layer: "L1_CONTEXTUAL_PLATFORM" as const,
      priority: 3,
      scope: {},
      status: "ACTIVE" as const,
    },
    {
      policyId: "two",
      policyKey: "sample.two",
      version: 1,
      layer: "L1_CONTEXTUAL_PLATFORM" as const,
      priority: 3,
      scope: {},
      status: "ACTIVE" as const,
    },
    {
      policyId: "draft",
      policyKey: "sample.draft",
      version: 1,
      layer: "L0_PLATFORM" as const,
      priority: 100,
      scope: {},
      status: "DRAFT" as const,
    },
    {
      policyId: "other",
      policyKey: "sample.other",
      version: 1,
      layer: "L0_PLATFORM" as const,
      priority: 100,
      scope: { serviceId: "community" as const },
      status: "ACTIVE" as const,
    },
  ];
  const plan = planPolicyPrecedence(context, candidates);
  assert.deepEqual(
    plan.ordered.map((item) => item.policyId),
    ["one", "two"],
  );
  assert.deepEqual(plan.equalPrecedenceGroups, [["one", "two"]]);
  assert.equal(
    policyScopeSchema.safeParse({ unexpected: "scope" }).success,
    false,
  );
  assert.throws(
    () => assertPolicyTransition("RETIRED", "ACTIVE"),
    /not allowed/,
  );
});
