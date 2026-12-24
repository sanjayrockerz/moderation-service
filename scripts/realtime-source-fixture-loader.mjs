// Synthetic encoder test only. No Kafka, gateway, eviction or owner action is invoked.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import ts from "typescript";
const moduleRequire = createRequire(import.meta.url);
export async function captureRealtimeReceipt(root, source, instance) {
  const head = execFileSync("git", ["-C", root, "rev-parse", "HEAD"], {
    encoding: "utf8",
  }).trim();
  if (head !== "bc70dbc91aff4996438135690c1727c76354951a")
    throw new Error("Unexpected Realtime source revision");
  const file =
    "apps/realtime-service/src/realtime/ban-enforcement-event.consumer.ts";
  const constants = "libs/shared-events/src/index.ts";
  execFileSync(
    "git",
    ["-C", root, "diff", "--exit-code", "HEAD", "--", file, constants],
    { stdio: "pipe" },
  );
  const shared = fs.readFileSync(path.join(root, constants), "utf8");
  if (
    !shared.includes('HUB_EVENTS: "community.events"') ||
    !shared.includes(
      'COMMUNITY_BAN_ENFORCEMENT_ACK: "community.ban.enforcement.ack.v1"',
    )
  )
    throw new Error("Unexpected receipt vocabulary");
  const code = ts.transpileModule(
    fs.readFileSync(path.join(root, file), "utf8"),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        experimentalDecorators: true,
      },
    },
  ).outputText;
  const module = { exports: {} };
  const resolve = (id) => {
    if (id === "@nestjs/common" || id === "node:fs" || id === "node:crypto") return moduleRequire(id);
    if (id === "kafkajs")
      return {
        Kafka: class {
          constructor() {
            throw new Error("Kafka forbidden");
          }
        },
      };
    if (id === "@community/shared-events")
      return {
        KafkaTopics: { HUB_EVENTS: "community.events" },
        KafkaEventTypes: {
          COMMUNITY_BAN_ENFORCEMENT_ACK: "community.ban.enforcement.ack.v1",
        },
      };
    throw new Error("Unexpected Realtime runtime dependency: " + id);
  };
  vm.compileFunction(code, ["require", "module", "exports"], {
    filename: path.join(root, file),
  })(resolve, module, module.exports);
  const consumer = new module.exports.BanEnforcementEventConsumer(
    {},
    new Proxy(
      {},
      {
        get() {
          throw new Error("Gateway access forbidden");
        },
      },
    ),
  );
  consumer.instanceId = instance;
  let captured;
  await consumer.publishAck(
    {
      send: async (message) => {
        captured = message;
      },
    },
    source,
  );
  if (!captured || captured.acks !== -1 || captured.messages.length !== 1)
    throw new Error("Unexpected publish shape");
  return JSON.parse(captured.messages[0].value);
}
