import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { ConfigService } from "@nestjs/config";
import { SyntheticRolloutService } from "../src/modules/shadow/application/synthetic-rollout.service.js";
import {
  initialSyntheticRollout,
  syntheticRolloutFingerprint,
  syntheticRolloutRequestSchema,
  SyntheticRolloutError,
  transitionSyntheticRollout,
} from "../src/modules/shadow/domain/synthetic-rollout.js";
import { syntheticFixturePseudonym } from "./support/synthetic-pseudonym.js";

const base = {
  rehearsalRef: "synthetic:rollout:fixture",
  requestRef: "synthetic:rollout-request:start",
  expectedRevision: 0,
};
const start = { ...base, action: "START_SHADOW" as const };
test("rollout requires matched observations, fences revisions and rolls back to one simulated authority", () => {
  const shadow = transitionSyntheticRollout(initialSyntheticRollout(), start);
  assert.equal(shadow.phase, "SHADOW");
  assert.throws(
    () =>
      transitionSyntheticRollout(shadow, {
        ...base,
        action: "SIMULATE_TRANSFER",
        expectedRevision: 1,
      }),
    (e: unknown) =>
      e instanceof SyntheticRolloutError && e.code === "NOT_READY",
  );
  assert.throws(
    () => transitionSyntheticRollout(shadow, start),
    (e: unknown) => e instanceof SyntheticRolloutError && e.code === "STALE",
  );
  const mismatch = transitionSyntheticRollout(shadow, {
    ...base,
    action: "OBSERVE",
    expectedRevision: 1,
    legacy: "NO_MATCH",
    candidate: "REVIEW_REQUIRED",
  });
  assert.throws(
    () =>
      transitionSyntheticRollout(mismatch, {
        ...base,
        action: "SIMULATE_TRANSFER",
        expectedRevision: 2,
      }),
    /NOT_READY/,
  );
  const observed = transitionSyntheticRollout(shadow, {
    ...base,
    action: "OBSERVE",
    expectedRevision: 1,
    legacy: "NO_MATCH",
    candidate: "NO_MATCH",
  });
  const transferred = transitionSyntheticRollout(observed, {
    ...base,
    action: "SIMULATE_TRANSFER",
    expectedRevision: 2,
  });
  assert.equal(transferred.phase, "SIMULATED_MODERATION");
  const rolledBack = transitionSyntheticRollout(transferred, {
    ...base,
    action: "ROLLBACK",
    expectedRevision: 3,
  });
  assert.equal(rolledBack.phase, "SOURCE");
  assert.equal(
    transitionSyntheticRollout(rolledBack, { ...start, expectedRevision: 4 })
      .generation,
    2,
  );
  assert.throws(
    () =>
      transitionSyntheticRollout(rolledBack, {
        ...base,
        action: "ROLLBACK",
        expectedRevision: 4,
      }),
    /INVALID_TRANSITION/,
  );
});
test("rollout rejects extra fields and fingerprints semantic input", () => {
  assert.equal(
    syntheticRolloutRequestSchema.safeParse({ ...start, dispatch: true })
      .success,
    false,
  );
  assert.equal(
    syntheticRolloutRequestSchema.safeParse({ ...start, rehearsalRef: "real" })
      .success,
    false,
  );
  assert.equal(
    syntheticRolloutFingerprint(start),
    syntheticRolloutFingerprint({ ...start }),
  );
  assert.notEqual(
    syntheticRolloutFingerprint(start),
    syntheticRolloutFingerprint({ ...start, expectedRevision: 1 }),
  );
});

test("timeout, stale and partial observations block simulated transfer", () => {
  const shadow = transitionSyntheticRollout(initialSyntheticRollout(), start);
  for (const candidate of [
    "TIMEOUT",
    "STALE",
    "PARTIAL_FAILURE",
    "UNAVAILABLE",
  ] as const) {
    const observed = transitionSyntheticRollout(shadow, {
      ...base,
      action: "OBSERVE",
      expectedRevision: 1,
      legacy: "NO_MATCH",
      candidate,
    });
    assert.equal(observed.mismatches, 1);
    assert.throws(
      () =>
        transitionSyntheticRollout(observed, {
          ...base,
          action: "SIMULATE_TRANSFER",
          expectedRevision: 2,
        }),
      /NOT_READY/,
    );
  }
});
test("production and default configuration deny rehearsal before repository access", async () => {
  let calls = 0;
  const repo = {
    execute: async () => {
      calls++;
    },
  };
  for (const config of [
    { NODE_ENV: "production", SYNTHETIC_WORKFLOW_ENABLED: true },
    { NODE_ENV: "test" },
  ]) {
    const service = new SyntheticRolloutService(
      new ConfigService(config),
      repo as never,
    );
    await assert.rejects(service.execute(start), /disabled/);
  }
  assert.equal(calls, 0);
});
test("synthetic pseudonyms are stable within a source and unlinkable across sources or keys", () => {
  const key = randomBytes(32);
  const fixture = "synthetic:identity-fixture:person-a";
  const first = syntheticFixturePseudonym("chat", fixture, key);
  assert.equal(first, syntheticFixturePseudonym("chat", fixture, key));
  assert.notEqual(
    first.split(":")[2],
    syntheticFixturePseudonym("community", fixture, key).split(":")[2],
  );
  assert.notEqual(
    first,
    syntheticFixturePseudonym("chat", fixture, randomBytes(32)),
  );
  assert.throws(() => syntheticFixturePseudonym("chat", "raw-identity", key));
  assert.throws(() =>
    syntheticFixturePseudonym("chat", fixture, Buffer.alloc(1)),
  );
});
