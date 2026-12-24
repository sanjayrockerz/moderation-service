import { createHash } from "node:crypto";
import { z } from "zod";
import { syntheticDecisionResultSchema } from "../../decisioning/domain/contracts.js";

const syntheticRef = z
  .string()
  .regex(/^synthetic:[a-z0-9][a-z0-9:._/-]{0,120}$/);

export const syntheticShadowActionSchema = z.enum([
  "SYNTHETIC_REVIEW_QUEUE",
  "NO_DOMAIN_CHANGE",
]);

export const syntheticShadowRequestSchema = z
  .object({
    decision: syntheticDecisionResultSchema,
    proposedAction: syntheticShadowActionSchema,
  })
  .strict();

export const syntheticShadowResultSchema = z
  .object({
    simulationId: syntheticRef,
    decisionId: syntheticRef,
    subjectRef: syntheticRef,
    sourceRevision: syntheticRef,
    policyId: syntheticRef,
    policyVersion: z.number().int().positive(),
    proposedAction: syntheticShadowActionSchema,
    outcome: z.literal("SIMULATED_ONLY"),
    dispatchStatus: z.literal("NOT_DISPATCHED"),
    explanationRef: syntheticRef,
    syntheticOnly: z.literal(true),
  })
  .strict();

export type SyntheticShadowResult = z.infer<typeof syntheticShadowResultSchema>;

/** Pure simulator. It has no enforcement service, adapter, or network dependency. */
export function simulateSyntheticShadow(input: unknown): SyntheticShadowResult {
  const request = syntheticShadowRequestSchema.parse(input);
  const { decision, proposedAction } = request;
  const expectedAction =
    decision.outcome === "REVIEW_REQUIRED"
      ? "SYNTHETIC_REVIEW_QUEUE"
      : "NO_DOMAIN_CHANGE";
  if (proposedAction !== expectedAction) {
    throw new Error(
      "Synthetic proposed action does not match the decision outcome",
    );
  }
  const simulationId = `synthetic:shadow:${createHash("sha256")
    .update(JSON.stringify(request))
    .digest("hex")
    .slice(0, 32)}`;
  return syntheticShadowResultSchema.parse({
    simulationId,
    decisionId: decision.decisionId,
    subjectRef: decision.subject.localId,
    sourceRevision: decision.subject.revision,
    policyId: decision.policyBinding.policyId,
    policyVersion: decision.policyBinding.version,
    proposedAction,
    outcome: "SIMULATED_ONLY",
    dispatchStatus: "NOT_DISPATCHED",
    explanationRef: `synthetic:decision-trace:${decision.decisionId.slice("synthetic:decision:".length)}`,
    syntheticOnly: true,
  });
}
