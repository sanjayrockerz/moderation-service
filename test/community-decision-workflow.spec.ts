import assert from "node:assert/strict";
import test from "node:test";
import { SyntheticCommunityDecisionWorkflowService } from "../src/modules/workflow/synthetic-community-decision-workflow.service.js";

test("a pending report handoff remains a typed pending workflow outcome and does not call decisioning", async () => {
  let decisionCalls = 0;
  const service = new SyntheticCommunityDecisionWorkflowService(
    { get: async () => null, addEvidenceReference: async () => null } as never,
    {
      accept: async () => ({
        status: "PENDING",
        intakeRef: "synthetic:event:pending-workflow",
        syntheticOnly: true,
      }),
    } as never,
    { execute: async () => (decisionCalls += 1) } as never,
  );
  const result = await service.execute(
    {
      contractVersion: "1.0",
      handoff: {
        contractVersion: "1.0",
        sourceService: "community-service",
        sourceEventType: "community.report.submitted",
        sourceVersion: "1.0",
        occurredAt: "2026-12-15T00:00:00.000Z",
        eventRef: "synthetic:event:pending-workflow",
        reportRef: "synthetic:community-report:pending-workflow",
        communityRef: "synthetic:community:pending-workflow",
      },
      assessmentFixture: "FINDING_PRESENT",
      evidenceFixture: "AVAILABLE",
    },
    { actorRef: "synthetic:actor:local-admin", role: "SYNTHETIC_ADMIN" },
    "synthetic:actor:local-admin",
  );
  assert.deepEqual(result, {
    status: "INTAKE_NOT_READY",
    intake: {
      status: "PENDING",
      intakeRef: "synthetic:event:pending-workflow",
      syntheticOnly: true,
    },
  });
  assert.equal(decisionCalls, 0);
});
