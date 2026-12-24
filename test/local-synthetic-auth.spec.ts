import assert from "node:assert/strict";
import test from "node:test";
import { LocalSyntheticCaseAuthorization } from "../src/modules/cases/application/case-authorization.port.js";
import { EnvironmentLocalCaseAuthenticator } from "../src/modules/cases/http/local-synthetic-auth.js";

const adminToken = "a".repeat(40);
const reviewerToken = "b".repeat(40);
const observerToken = "c".repeat(40);

function authenticator() {
  const config = new Map<string, string>([
    ["LOCAL_SYNTHETIC_ADMIN_TOKEN", adminToken],
    ["LOCAL_SYNTHETIC_REVIEWER_TOKEN", reviewerToken],
    ["LOCAL_SYNTHETIC_OBSERVER_TOKEN", observerToken],
  ]);
  return new EnvironmentLocalCaseAuthenticator({
    get: (key: string) => config.get(key),
  } as never);
}

test("local principal credentials authenticate distinct fixed roles", () => {
  const auth = authenticator();
  assert.deepEqual(auth.authenticate(`Bearer ${adminToken}`), {
    actorRef: "synthetic:local-admin",
    role: "SYNTHETIC_ADMIN",
  });
  assert.deepEqual(auth.authenticate(`Bearer ${reviewerToken}`), {
    actorRef: "synthetic:local-reviewer",
    role: "SYNTHETIC_REVIEWER",
  });
  assert.equal(auth.authenticate(`Bearer ${"x".repeat(40)}`), null);
  assert.equal(auth.authenticate(undefined), null);
});

test("local role matrix denies observer writes and allows reviewer workflow only", async () => {
  const authorization = new LocalSyntheticCaseAuthorization();
  const observer = {
    actorRef: "synthetic:local-observer",
    role: "SYNTHETIC_OBSERVER" as const,
  };
  const reviewer = {
    actorRef: "synthetic:local-reviewer",
    role: "SYNTHETIC_REVIEWER" as const,
  };
  await assert.rejects(
    authorization.authorize("ASSIGN_CASE", "synthetic:case:test", observer),
  );
  assert.deepEqual(
    await authorization.authorize("READ_CASE", "synthetic:case:test", observer),
    { actorRef: observer.actorRef },
  );
  assert.deepEqual(
    await authorization.authorize(
      "RELATE_CASE",
      "synthetic:case:test",
      reviewer,
    ),
    { actorRef: reviewer.actorRef },
  );
  await assert.rejects(
    authorization.authorize("CREATE_CASE", "synthetic:case:test", reviewer),
  );
});
