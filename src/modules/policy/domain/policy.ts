import { z } from "zod";
import {
  sourceSystemIdSchema,
  subjectKindSchema,
} from "../../domain-contracts/domain/contracts.js";

export const policyKeySchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9._/-]{0,127}$/);

export const policyLayerSchema = z.enum([
  "L0_PLATFORM",
  "L1_CONTEXTUAL_PLATFORM",
  "L2_DOMAIN_GOVERNANCE",
]);

export const policyLifecycleStatusSchema = z.enum([
  "DRAFT",
  "ACTIVE",
  "RETIRED",
]);

export const policyScopeSchema = z
  .object({
    serviceId: sourceSystemIdSchema.optional(),
    subjectKinds: z.array(subjectKindSchema).min(1).max(5).optional(),
    environment: z
      .string()
      .regex(/^[a-z][a-z0-9-]{0,62}$/)
      .optional(),
  })
  .strict()
  .superRefine((scope, context) => {
    if (
      scope.subjectKinds &&
      new Set(scope.subjectKinds).size !== scope.subjectKinds.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["subjectKinds"],
        message: "subjectKinds must not contain duplicates",
      });
    }
  });

const jsonObjectSchema = z.record(z.string(), z.json());

export const policyDocumentSchema = z
  .object({
    schemaVersion: z.string().regex(/^v[1-9][0-9]*$/),
    content: jsonObjectSchema,
  })
  .strict()
  .superRefine((document, context) => {
    const size = Buffer.byteLength(JSON.stringify(document), "utf8");
    if (size > 65_536) {
      context.addIssue({
        code: "custom",
        path: ["content"],
        message: "policy document exceeds the 64 KiB storage limit",
      });
    }
  });

export const policyVersionInputSchema = z
  .object({
    layer: policyLayerSchema,
    priority: z.number().int().safe(),
    scope: policyScopeSchema,
    document: policyDocumentSchema,
  })
  .strict();

export const createPolicyInputSchema = z
  .object({
    key: policyKeySchema,
    initialVersion: policyVersionInputSchema,
    reason: z.string().trim().min(1).max(512).optional(),
    correlationId: z.string().min(1).max(128).optional(),
  })
  .strict();

export const policyStatusTransitionInputSchema = z
  .object({
    nextStatus: policyLifecycleStatusSchema,
    reason: z.string().trim().min(1).max(512).optional(),
    correlationId: z.string().min(1).max(128).optional(),
  })
  .strict();

export type PolicyKey = z.infer<typeof policyKeySchema>;
export type PolicyLayer = z.infer<typeof policyLayerSchema>;
export type PolicyLifecycleStatus = z.infer<typeof policyLifecycleStatusSchema>;
export type PolicyScope = z.infer<typeof policyScopeSchema>;
export type PolicyDocument = z.infer<typeof policyDocumentSchema>;
export type PolicyVersionInput = z.infer<typeof policyVersionInputSchema>;
export type CreatePolicyInput = z.infer<typeof createPolicyInputSchema>;
export type PolicyStatusTransitionInput = z.infer<
  typeof policyStatusTransitionInputSchema
>;

const allowedTransitions: Record<
  PolicyLifecycleStatus,
  readonly PolicyLifecycleStatus[]
> = {
  DRAFT: ["ACTIVE", "RETIRED"],
  ACTIVE: ["RETIRED"],
  RETIRED: [],
};

export class InvalidPolicyTransitionError extends Error {
  constructor(from: PolicyLifecycleStatus, to: PolicyLifecycleStatus) {
    super(`Policy lifecycle transition ${from} -> ${to} is not allowed`);
    this.name = "InvalidPolicyTransitionError";
  }
}

export class PolicyNotFoundError extends Error {
  constructor(key: string, version?: number) {
    super(
      version === undefined
        ? `Policy ${key} was not found`
        : `Policy ${key} version ${version} was not found`,
    );
    this.name = "PolicyNotFoundError";
  }
}

export class ActivePolicyVersionConflictError extends Error {
  constructor() {
    super("Another version of this policy is active; retire it first");
    this.name = "ActivePolicyVersionConflictError";
  }
}

export function assertPolicyTransition(
  from: PolicyLifecycleStatus,
  to: PolicyLifecycleStatus,
): void {
  if (!allowedTransitions[from].includes(to)) {
    throw new InvalidPolicyTransitionError(from, to);
  }
}
