import { createHash } from "node:crypto";
import { z } from "zod";

const rehearsalRef = z
  .string()
  .regex(/^synthetic:rollout:[a-z0-9][a-z0-9-]{0,63}$/);
const requestRef = z
  .string()
  .regex(/^synthetic:rollout-request:[a-z0-9][a-z0-9-]{0,63}$/);
const outcome = z.enum(["REVIEW_REQUIRED", "NO_MATCH", "INSUFFICIENT_CONTEXT"]);
const candidateOutcome = z.enum([
  "REVIEW_REQUIRED",
  "NO_MATCH",
  "INSUFFICIENT_CONTEXT",
  "TIMEOUT",
  "STALE",
  "PARTIAL_FAILURE",
  "UNAVAILABLE",
]);
const base = {
  rehearsalRef,
  requestRef,
  expectedRevision: z.number().int().min(0).max(1_000_000),
};
export const syntheticRolloutRequestSchema = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("START_SHADOW") }).strict(),
  z
    .object({
      ...base,
      action: z.literal("OBSERVE"),
      legacy: outcome,
      candidate: candidateOutcome,
    })
    .strict(),
  z.object({ ...base, action: z.literal("SIMULATE_TRANSFER") }).strict(),
  z.object({ ...base, action: z.literal("ROLLBACK") }).strict(),
]);
export type SyntheticRolloutRequest = z.infer<
  typeof syntheticRolloutRequestSchema
>;
export type SyntheticRolloutState = {
  phase: "SOURCE" | "SHADOW" | "SIMULATED_MODERATION";
  revision: number;
  generation: number;
  observations: number;
  mismatches: number;
};
export const initialSyntheticRollout = (): SyntheticRolloutState => ({
  phase: "SOURCE",
  revision: 0,
  generation: 0,
  observations: 0,
  mismatches: 0,
});
export class SyntheticRolloutError extends Error {
  constructor(
    readonly code: "CONFLICT" | "STALE" | "INVALID_TRANSITION" | "NOT_READY",
  ) {
    super(code);
  }
}
export function syntheticRolloutFingerprint(
  request: SyntheticRolloutRequest,
): string {
  return createHash("sha256")
    .update(JSON.stringify(syntheticRolloutRequestSchema.parse(request)))
    .digest("hex");
}
/** Simulation only. No dispatcher or source authority is reachable from this function. */
export function transitionSyntheticRollout(
  state: SyntheticRolloutState,
  input: SyntheticRolloutRequest,
): SyntheticRolloutState {
  const request = syntheticRolloutRequestSchema.parse(input);
  if (request.expectedRevision !== state.revision)
    throw new SyntheticRolloutError("STALE");
  const next = { ...state, revision: state.revision + 1 };
  switch (request.action) {
    case "START_SHADOW":
      if (state.phase !== "SOURCE")
        throw new SyntheticRolloutError("INVALID_TRANSITION");
      return {
        ...next,
        phase: "SHADOW",
        generation: state.generation + 1,
        observations: 0,
        mismatches: 0,
      };
    case "OBSERVE":
      if (state.phase !== "SHADOW")
        throw new SyntheticRolloutError("INVALID_TRANSITION");
      return {
        ...next,
        observations: state.observations + 1,
        mismatches:
          state.mismatches + Number(request.legacy !== request.candidate),
      };
    case "SIMULATE_TRANSFER":
      if (state.phase !== "SHADOW")
        throw new SyntheticRolloutError("INVALID_TRANSITION");
      if (!state.observations || state.mismatches)
        throw new SyntheticRolloutError("NOT_READY");
      return { ...next, phase: "SIMULATED_MODERATION" };
    case "ROLLBACK":
      if (state.phase === "SOURCE")
        throw new SyntheticRolloutError("INVALID_TRANSITION");
      return { ...next, phase: "SOURCE" };
  }
}
