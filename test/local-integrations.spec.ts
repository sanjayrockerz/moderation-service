import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import { validateEnvironment } from "../src/config/environment.js";
import { ServiceIdentityService } from "../src/modules/service-auth/service-identity.js";
import {
  checkLocalReference,
  localReportSchema,
  localScopeFixtures,
} from "../src/modules/local-integrations/source-report.contract.js";
import { syntheticTransportReceiptSchema } from "../src/modules/local-integrations/transport-receipts.service.js";

const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const config = validateEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:placeholder@127.0.0.1:54329/not_connected",
  SERVICE_AUTH_PUBLIC_KEY_PEM: keys.publicKey
    .export({ type: "spki", format: "pem" })
    .toString(),
  SERVICE_AUTH_ISSUER: "fixture-issuer",
  SERVICE_AUTH_AUDIENCE: "moderation-local",
  SERVICE_AUTH_GRANTS_JSON: JSON.stringify([
    {
      subject: "dm-service",
      operations: ["PROCESS_DM_REPORT"],
      sources: ["normal-dm"],
    },
    {
      subject: "realtime-service",
      operations: ["RECEIVE_REALTIME_RECEIPT"],
      sources: ["realtime"],
    },
  ]),
});
const identities = new ServiceIdentityService(new ConfigService(config));
function token(scope: string, extra: Record<string, unknown> = {}) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString("base64url");
  const data =
    encode({ alg: "RS256", typ: "JWT", kid: "fixture" }) +
    "." +
    encode({
      iss: "fixture-issuer",
      aud: "moderation-local",
      sub: "dm-service",
      service: "dm-service",
      scope: [scope],
      jti: randomUUID(),
      iat: now,
      exp: now + 60,
      ...extra,
    });
  return (
    "Bearer " +
    data +
    "." +
    sign("RSA-SHA256", Buffer.from(data), keys.privateKey).toString("base64url")
  );
}
test("source-scoped references reject payloads and cross-scope access", () => {
  for (const source of Object.keys(localScopeFixtures) as Array<
    keyof typeof localScopeFixtures
  >) {
    const fixture = localScopeFixtures[source];
    const report = {
      contractVersion: "1.0",
      syntheticOnly: true,
      source,
      reportRef: "synthetic:source-report:one",
      scopeRef: fixture.scopeRef,
      messageRef: fixture.messageRef,
      revision: fixture.revision,
    };
    assert.equal(localReportSchema.safeParse(report).success, true);
    assert.equal(
      checkLocalReference(localReportSchema.parse(report)),
      "AVAILABLE",
    );
    assert.equal(
      checkLocalReference(
        localReportSchema.parse({
          ...report,
          messageRef: "synthetic:source-message:other",
        }),
      ),
      "DENIED",
    );
    assert.equal(
      checkLocalReference(
        localReportSchema.parse({
          ...report,
          revision: "synthetic:revision:old",
        }),
      ),
      "STALE",
    );
    for (const field of ["body", "reporterId", "attachments", "identity"]) {
      assert.equal(
        localReportSchema.safeParse({ ...report, [field]: "forbidden" })
          .success,
        false,
      );
    }
  }
});
test("expired sessions, deleted messages and unavailable group context fail closed", () => {
  const base = {
    contractVersion: "1.0",
    syntheticOnly: true,
    reportRef: "synthetic:source-report:one",
    revision: "synthetic:revision:one",
  };
  assert.equal(
    checkLocalReference(
      localReportSchema.parse({
        ...base,
        source: "anonymous-chat",
        scopeRef: "synthetic:anonymous-session:expired",
        messageRef: "synthetic:source-message:anonymous",
      }),
    ),
    "STALE",
  );
  assert.equal(
    checkLocalReference(
      localReportSchema.parse({
        ...base,
        source: "normal-dm",
        scopeRef: "synthetic:dm-conversation:one",
        messageRef: "synthetic:source-message:deleted-dm",
      }),
    ),
    "STALE",
  );
  assert.equal(
    checkLocalReference(
      localReportSchema.parse({
        ...base,
        source: "normal-group-chat",
        scopeRef: "synthetic:chat-group:unavailable",
        messageRef: "synthetic:source-message:group",
      }),
    ),
    "UNAVAILABLE",
  );
});
test("workload tokens bind audience, service, grant and scope", () => {
  const identity = identities.authenticate(
    token("moderation:normal-dm:report"),
  );
  assert.ok(identity);
  assert.equal(
    identities.permits(identity, "PROCESS_DM_REPORT", "normal-dm"),
    true,
  );
  assert.equal(
    identities.permits(identity, "PROCESS_GROUP_REPORT", "normal-group-chat"),
    false,
  );
  const wrongScope = identities.authenticate(
    token("moderation:realtime:receipt"),
  );
  assert.ok(wrongScope);
  assert.equal(
    identities.permits(wrongScope, "PROCESS_DM_REPORT", "normal-dm"),
    false,
  );
  assert.equal(
    identities.authenticate(
      token("moderation:normal-dm:report", { aud: "wrong" }),
    ),
    null,
  );
  assert.equal(
    identities.authenticate(
      token("moderation:normal-dm:report", { service: "other" }),
    ),
    null,
  );
  assert.equal(
    identities.authenticate(token("moderation:normal-dm:report", { exp: 1 })),
    null,
  );
});
test("transport receipts reject authority and content fields", () => {
  const receipt = {
    contractVersion: "1.0",
    syntheticOnly: true,
    operationRef: "synthetic:transport-operation:one",
    instanceRef: "synthetic:transport-instance:one",
    generation: 2,
    outcome: "DELIVERED",
  };
  assert.equal(
    syntheticTransportReceiptSchema.safeParse(receipt).success,
    true,
  );
  assert.equal(
    syntheticTransportReceiptSchema.safeParse({
      ...receipt,
      membershipChanged: true,
    }).success,
    false,
  );
});
