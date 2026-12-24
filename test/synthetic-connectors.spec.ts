import assert from "node:assert/strict";
import test from "node:test";
import { ConfigService } from "@nestjs/config";
import {
  syntheticConnectorRequestSchema,
  syntheticConnectorResponseSchema,
} from "../src/modules/local-integrations/connector-contract.js";
import { SyntheticConnectorService } from "../src/modules/local-integrations/synthetic-connector.service.js";
import {
  localScopeFixtures,
  type ReportSource,
} from "../src/modules/local-integrations/source-report.contract.js";

const base = {
  contractVersion: "1.0",
  syntheticOnly: true,
  requestRef: "synthetic:connector-request:fixture",
};
const sources: ReportSource[] = [
  "anonymous-chat",
  "normal-dm",
  "normal-group-chat",
  "community-messaging",
];
test("all source contracts reject extra fields, wrong versions and cross-source scopes", () => {
  for (const source of sources) {
    const fixture = localScopeFixtures[source];
    const report = {
      contractVersion: "1.0",
      syntheticOnly: true,
      source,
      reportRef: "synthetic:source-report:fixture",
      scopeRef: fixture.scopeRef,
      messageRef: fixture.messageRef,
      revision: fixture.revision,
    };
    const request = { ...base, track: source, report };
    assert.equal(
      syntheticConnectorRequestSchema.safeParse(request).success,
      true,
    );
    assert.equal(
      syntheticConnectorRequestSchema.safeParse({
        ...request,
        contractVersion: "2.0",
      }).success,
      false,
    );
    assert.equal(
      syntheticConnectorRequestSchema.safeParse({
        ...request,
        report: { ...report, reporterId: "forbidden" },
      }).success,
      false,
    );
    assert.equal(
      syntheticConnectorRequestSchema.safeParse({
        ...request,
        track: source === "normal-dm" ? "anonymous-chat" : "normal-dm",
      }).success,
      false,
    );
  }
  assert.equal(
    syntheticConnectorResponseSchema.safeParse({
      ...base,
      status: "ACCEPTED",
      body: "forbidden",
    }).success,
    false,
  );
});
test("connector is disabled in production and by default before authentication or handlers", async () => {
  let calls = 0;
  const identity = {
    authenticate: () => {
      calls++;
      return null;
    },
  };
  for (const settings of [
    { NODE_ENV: "production", SYNTHETIC_WORKFLOW_ENABLED: true },
    { NODE_ENV: "test" },
  ]) {
    const service = new SyntheticConnectorService(
      new ConfigService(settings),
      identity as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    assert.equal(
      await service.process({
        ...base,
        track: "auth-profile",
        operation: "CHECK_WORKLOAD",
      }),
      null,
    );
  }
  assert.equal(calls, 0);
});
test("failed authentication and unavailable audit cannot dispatch a synthetic handler", async () => {
  let calls = 0;
  const identity = { authenticate: () => null, permits: () => true };
  const audit = {
    append: async () => {
      throw new Error("unavailable");
    },
  };
  const handler = {
    process: async () => {
      calls++;
    },
  };
  const service = new SyntheticConnectorService(
    new ConfigService({ NODE_ENV: "test", SYNTHETIC_WORKFLOW_ENABLED: true }),
    identity as never,
    audit as never,
    {} as never,
    handler as never,
    {} as never,
  );
  const request = {
    ...base,
    track: "normal-dm",
    report: {
      contractVersion: "1.0",
      syntheticOnly: true,
      source: "normal-dm",
      reportRef: "synthetic:source-report:fixture",
      scopeRef: "synthetic:dm-conversation:one",
    },
  };
  assert.equal((await service.process(request))?.status, "UNAVAILABLE");
  assert.equal(calls, 0);
});
