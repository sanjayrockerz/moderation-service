import assert from "node:assert/strict";
import test from "node:test";
import { Test } from "@nestjs/testing";
import { ContextModule } from "../src/modules/context/context.module.js";
import { SyntheticContextAccess } from "../src/modules/context/application/synthetic-context-access.js";

test("Nest context module is registered but fails closed by default", async () => {
  const moduleRef = await Test.createTestingModule({
    imports: [ContextModule],
  }).compile();
  try {
    const access = moduleRef.get(SyntheticContextAccess);
    const result = await access.retrieve(
      {
        contractVersion: "1.0",
        requestRef: "synthetic:context-request:default-deny",
        purpose: "SYNTHETIC_CASE_REVIEW",
        sourceSystem: "synthetic-test",
        subjectRef: "synthetic:subject:1",
        sourceRef: "synthetic:source:1",
        expectedRevision: "synthetic:revision:1",
        requestedFields: ["subjectRef", "sourceRef", "revision"],
      },
      "synthetic:actor:test",
    );
    assert.equal(result.status, "DENIED");
    assert.equal(result.audit.result, "DENIED");
  } finally {
    await moduleRef.close();
  }
});
