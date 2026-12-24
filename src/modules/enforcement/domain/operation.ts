import { z } from "zod";

const syntheticRef = /^synthetic:[a-z0-9][a-z0-9:._/-]{0,120}$/;
const syntheticKey = /^synthetic:enforcement:[a-z0-9][a-z0-9-]{0,80}$/;
// A local simulation resource bound, not a production retry policy.
export const SYNTHETIC_MAX_ATTEMPTS = 3;

export const syntheticOperationKeySchema = z
  .string()
  .regex(syntheticKey, "must be a synthetic enforcement idempotency key");
export const syntheticOperationReferenceSchema = z
  .string()
  .regex(syntheticRef, "must be a synthetic test reference");

export const syntheticEnforcementDomainSchema = z.enum([
  "CHAT_TEST",
  "COMMUNITY_TEST",
]);
export const syntheticEnforcementStatusSchema = z.enum([
  "PENDING",
  "IN_PROGRESS",
  "PARTIALLY_APPLIED",
  "APPLIED",
  "FAILED",
  "STALE",
  "SUPERSEDED",
]);
export const syntheticEnforcementReceiptOutcomeSchema = z.enum([
  "PARTIALLY_APPLIED",
  "APPLIED",
  "FAILED",
  "STALE",
]);

export const syntheticEnforcementOperationCreateSchema = z
  .object({
    idempotencyKey: syntheticOperationKeySchema,
    domain: syntheticEnforcementDomainSchema,
    action: z.enum([
      "RECORD_CHAT_REVIEW_MARKER",
      "RECORD_COMMUNITY_REVIEW_MARKER",
    ]),
    scope: z.enum(["MESSAGE_REFERENCE", "ENTITY_REFERENCE"]),
    targetReference: syntheticOperationReferenceSchema,
    decisionReference: syntheticOperationReferenceSchema,
    policyVersionReference: syntheticOperationReferenceSchema,
    expectedGeneration: z.number().int().positive().max(2_147_483_647),
  })
  .strict()
  .superRefine((input, context) => {
    const matches =
      (input.domain === "CHAT_TEST" &&
        input.action === "RECORD_CHAT_REVIEW_MARKER" &&
        input.scope === "MESSAGE_REFERENCE") ||
      (input.domain === "COMMUNITY_TEST" &&
        input.action === "RECORD_COMMUNITY_REVIEW_MARKER" &&
        input.scope === "ENTITY_REFERENCE");
    if (!matches) {
      context.addIssue({
        code: "custom",
        path: ["domain"],
        message: "domain, local test action, and scope must match",
      });
    }
  });

export const syntheticEnforcementReceiptSchema = z
  .object({
    receiptKey: z
      .string()
      .regex(/^synthetic:receipt:[a-z0-9][a-z0-9:._/-]{0,100}$/),
    idempotencyKey: syntheticOperationKeySchema,
    attemptNumber: z.number().int().positive(),
    adapterDomain: syntheticEnforcementDomainSchema,
    outcome: syntheticEnforcementReceiptOutcomeSchema,
    observedGeneration: z.number().int().positive().nullable(),
    effectReference: syntheticOperationReferenceSchema.nullable(),
  })
  .strict()
  .superRefine((receipt, context) => {
    if (
      receipt.outcome === "APPLIED" &&
      (receipt.observedGeneration === null || receipt.effectReference === null)
    ) {
      context.addIssue({
        code: "custom",
        path: ["effectReference"],
        message:
          "an applied receipt must identify the synthetic effect and generation",
      });
    }
    if (receipt.outcome === "STALE" && receipt.observedGeneration === null) {
      context.addIssue({
        code: "custom",
        path: ["observedGeneration"],
        message: "a stale receipt must report the observed generation",
      });
    }
  });

export type SyntheticOperationKey = z.infer<typeof syntheticOperationKeySchema>;
export type SyntheticOperationReference = z.infer<
  typeof syntheticOperationReferenceSchema
>;
export type SyntheticEnforcementDomain = z.infer<
  typeof syntheticEnforcementDomainSchema
>;
export type SyntheticEnforcementStatus = z.infer<
  typeof syntheticEnforcementStatusSchema
>;
export type SyntheticEnforcementReceiptOutcome = z.infer<
  typeof syntheticEnforcementReceiptOutcomeSchema
>;
export type SyntheticEnforcementOperationCreate = z.infer<
  typeof syntheticEnforcementOperationCreateSchema
>;
export type SyntheticEnforcementReceiptInput = z.infer<
  typeof syntheticEnforcementReceiptSchema
>;

const allowedTransitions: Record<
  SyntheticEnforcementStatus,
  readonly SyntheticEnforcementStatus[]
> = {
  PENDING: ["IN_PROGRESS", "SUPERSEDED"],
  IN_PROGRESS: ["PARTIALLY_APPLIED", "APPLIED", "FAILED", "STALE"],
  PARTIALLY_APPLIED: ["IN_PROGRESS"],
  FAILED: ["IN_PROGRESS"],
  APPLIED: [],
  STALE: [],
  SUPERSEDED: [],
};

export class EnforcementConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnforcementConflictError";
  }
}

export class EnforcementNotFoundError extends Error {
  constructor() {
    super("Synthetic enforcement operation was not found");
    this.name = "EnforcementNotFoundError";
  }
}

export class InvalidEnforcementTransitionError extends Error {
  constructor(
    from: SyntheticEnforcementStatus,
    to: SyntheticEnforcementStatus,
  ) {
    super(`Synthetic enforcement transition ${from} -> ${to} is not allowed`);
    this.name = "InvalidEnforcementTransitionError";
  }
}

export function assertEnforcementTransition(
  from: SyntheticEnforcementStatus,
  to: SyntheticEnforcementStatus,
): void {
  if (!allowedTransitions[from].includes(to)) {
    throw new InvalidEnforcementTransitionError(from, to);
  }
}
