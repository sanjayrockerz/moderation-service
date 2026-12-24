import { z } from "zod";
import {
  assessmentStatusSchema,
  contextIdentifierSchema,
  findingOutcomeSchema,
  moderationSubjectSchema,
  sourceIdentifierSchema,
  supportedContractVersionSchema,
} from "../../domain-contracts/domain/contracts.js";
import {
  policyKeySchema,
  policyLayerSchema,
  policyScopeSchema,
} from "../../policy/domain/policy.js";
import {
  syntheticEvidenceIntegritySchema,
  syntheticEvidenceObservationSchema,
} from "./evidence-integrity.js";

const syntheticRefSchema = z
  .string()
  .regex(/^synthetic:[a-z0-9][a-z0-9:._/-]{0,120}$/);

const syntheticSubjectSchema = moderationSubjectSchema
  .extend({
    sourceSystem: z.literal("synthetic-test"),
    localId: syntheticRefSchema,
    revision: syntheticRefSchema,
  })
  .strict();

const syntheticSourceSchema = sourceIdentifierSchema
  .extend({
    sourceSystem: z.literal("synthetic-test"),
    localId: syntheticRefSchema,
    revision: syntheticRefSchema,
  })
  .strict();

const syntheticContextSchema = contextIdentifierSchema
  .extend({
    ownerSystem: z.literal("synthetic-test"),
    localId: syntheticRefSchema,
    revision: syntheticRefSchema.optional(),
  })
  .strict();

export const syntheticAssessmentRequestSchema = z
  .object({
    contractVersion: supportedContractVersionSchema,
    assessmentId: syntheticRefSchema,
    subject: syntheticSubjectSchema,
    source: syntheticSourceSchema,
    contexts: z.array(syntheticContextSchema).max(16),
    contextState: z.enum([
      "COMPLETE",
      "INCOMPLETE",
      "UNAVAILABLE",
      "DENIED",
      "STALE",
      "UNSUPPORTED",
    ]),
    fixture: z.enum([
      "FINDING_PRESENT",
      "FINDING_ABSENT",
      "UNCERTAIN",
      "UNSUPPORTED",
      "UNAVAILABLE",
      "FAILED",
    ]),
  })
  .strict();

export const syntheticPolicyBindingSchema = z
  .object({
    policyId: syntheticRefSchema,
    policyKey: policyKeySchema,
    version: z.number().int().positive(),
  })
  .strict();

export const syntheticPolicyRuleSchema = z
  .object({
    type: z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/),
    categoryId: z.literal("synthetic:test:fixture-finding").optional(),
    expectedOutcome: z.enum(["PRESENT", "ABSENT"]).optional(),
  })
  .strict()
  .superRefine((rule, context) => {
    if (
      rule.type === "FINDING_OUTCOME" &&
      (!rule.categoryId || !rule.expectedOutcome)
    ) {
      context.addIssue({
        code: "custom",
        path: ["expectedOutcome"],
        message:
          "FINDING_OUTCOME requires its bounded test category and outcome",
      });
    }
  });

export const syntheticDecisionRequestSchema = z
  .object({
    contractVersion: supportedContractVersionSchema,
    requestRef: syntheticRefSchema,
    authorityScopeRef: syntheticRefSchema.optional(),
    assessment: syntheticAssessmentRequestSchema,
    policyBinding: syntheticPolicyBindingSchema,
    evidenceObservations: z
      .array(syntheticEvidenceObservationSchema)
      .max(32)
      .optional(),
  })
  .strict();

export const syntheticPolicyFixtureSchema = z
  .object({
    policyId: syntheticRefSchema,
    policyKey: policyKeySchema,
    version: z.number().int().positive(),
    layer: policyLayerSchema,
    priority: z.number().int(),
    scope: policyScopeSchema,
    fixtureStatus: z.literal("TEST_ONLY"),
    rule: syntheticPolicyRuleSchema,
  })
  .strict();

export const syntheticPolicyFixturesSchema = z
  .array(syntheticPolicyFixtureSchema)
  .max(32)
  .superRefine((fixtures, context) => {
    const policyIds = new Set<string>();
    fixtures.forEach((fixture, index) => {
      if (policyIds.has(fixture.policyId)) {
        context.addIssue({
          code: "custom",
          path: [index, "policyId"],
          message:
            "a test preview may include only one immutable version per policy",
        });
      }
      policyIds.add(fixture.policyId);
    });
  });

/** Provider result allowlist for this test-only pipeline; it accepts no context or content payload. */
export const syntheticTestAssessmentSchema = z
  .object({
    recordType: z.literal("ASSESSMENT"),
    contractVersion: supportedContractVersionSchema,
    assessmentId: syntheticRefSchema,
    subject: syntheticSubjectSchema,
    contexts: z.array(syntheticContextSchema).max(16),
    status: assessmentStatusSchema,
    findings: z
      .array(
        z
          .object({
            recordType: z.literal("FINDING"),
            categoryId: z.literal("synthetic:test:fixture-finding"),
            outcome: findingOutcomeSchema,
            source: syntheticSourceSchema,
          })
          .strict(),
      )
      .max(1),
    assessedAt: z.string().datetime(),
    extensions: z.array(z.never()).max(0).default([]),
  })
  .strict();

export const assessmentProvenanceSchema = z
  .object({
    subjectRevision: syntheticRefSchema,
    sourceRef: syntheticRefSchema,
    sourceRevision: syntheticRefSchema,
    contextRefs: z.array(syntheticRefSchema).max(16),
  })
  .strict();

const assessmentProviderMetadataSchema = z
  .object({
    providerRef: syntheticRefSchema,
    providerVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    ruleVersion: syntheticRefSchema,
    provenance: assessmentProvenanceSchema,
    completeness: z.enum(["COMPLETE", "PARTIAL", "UNAVAILABLE"]),
    uncertainty: z.enum(["NONE", "PRESENT", "UNSUPPORTED"]),
  })
  .strict();

export const assessmentProviderResultSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("AVAILABLE"),
      ...assessmentProviderMetadataSchema.shape,
      assessment: syntheticTestAssessmentSchema,
    })
    .strict(),
  z
    .object({
      status: z.literal("UNSUPPORTED"),
      ...assessmentProviderMetadataSchema.shape,
    })
    .strict(),
  z
    .object({
      status: z.literal("UNAVAILABLE"),
      ...assessmentProviderMetadataSchema.shape,
    })
    .strict(),
  z
    .object({
      status: z.literal("FAILED"),
      ...assessmentProviderMetadataSchema.shape,
    })
    .strict(),
  z
    .object({
      status: z.literal("TIMEOUT"),
      ...assessmentProviderMetadataSchema.shape,
    })
    .strict(),
]);

export const syntheticDecisionOutcomeSchema = z.enum([
  "REVIEW_REQUIRED",
  "NO_MATCH",
  "INSUFFICIENT_EVIDENCE",
  "INCOMPLETE_CONTEXT",
  "UNSUPPORTED_INPUT",
  "ASSESSMENT_UNAVAILABLE",
  "ASSESSMENT_FAILED",
  "ASSESSMENT_TIMEOUT",
  "EVIDENCE_INSUFFICIENT",
  "EVIDENCE_STALE",
  "EVIDENCE_UNAVAILABLE",
  "EVIDENCE_CONFLICT",
  "POLICY_UNAVAILABLE",
  "STALE_SOURCE_REVISION",
  "CONTEXT_PROVENANCE_MISMATCH",
  "CONTEXT_DENIED",
  "CONTEXT_UNAVAILABLE",
  "CONTEXT_UNSUPPORTED",
  "STALE_POLICY_VERSION",
  "POLICY_BINDING_MISMATCH",
  "POLICY_CONFLICT",
  "UNSUPPORTED_RULE",
  "EVALUATION_ERROR",
  "NO_APPLICABLE_POLICY",
]);

export const syntheticDecisionTraceEntrySchema = z
  .object({
    step: z.enum([
      "INPUT_VALIDATED",
      "CONTEXT_CHECKED",
      "ASSESSMENT_REQUESTED",
      "ASSESSMENT_ACCEPTED",
      "POLICY_SCOPE_CHECKED",
      "POLICY_RULE_EVALUATED",
      "POLICY_CONFLICT_FOUND",
      "POLICY_BOUND",
      "OUTCOME_RECORDED",
    ]),
    result: z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/),
    reference: syntheticRefSchema.optional(),
  })
  .strict();

export const syntheticPolicyEvaluationOutcomeSchema = z.enum([
  "MATCH",
  "NO_MATCH",
  "INSUFFICIENT_CONTEXT",
  "CONFLICT",
  "UNSUPPORTED_RULE",
  "EVALUATION_ERROR",
  "NO_APPLICABLE_POLICY",
  "STALE_POLICY_VERSION",
  "POLICY_BINDING_MISMATCH",
  "POLICY_UNAVAILABLE",
  "NOT_EVALUATED",
]);

export const syntheticPolicyEvaluationSchema = z
  .object({
    outcome: syntheticPolicyEvaluationOutcomeSchema,
    rules: z
      .array(
        z
          .object({
            policyId: syntheticRefSchema,
            version: z.number().int().positive(),
            outcome: syntheticPolicyEvaluationOutcomeSchema,
          })
          .strict(),
      )
      .max(32),
  })
  .strict();

export const syntheticDecisionResultSchema = z
  .object({
    recordType: z.literal("DECISION"),
    decisionId: syntheticRefSchema,
    requestRef: syntheticRefSchema,
    outcome: syntheticDecisionOutcomeSchema,
    subject: syntheticSubjectSchema,
    source: syntheticSourceSchema,
    assessmentId: syntheticRefSchema,
    policyBinding: syntheticPolicyBindingSchema,
    policyBindings: z.array(syntheticPolicyBindingSchema).max(32),
    policyEvaluation: syntheticPolicyEvaluationSchema,
    evidenceIntegrity: syntheticEvidenceIntegritySchema,
    provenance: z
      .object({
        requestRef: syntheticRefSchema,
        subjectRevision: syntheticRefSchema,
        sourceRevision: syntheticRefSchema,
        assessmentId: syntheticRefSchema,
        policyId: syntheticRefSchema,
        policyVersion: z.number().int().positive(),
        policySnapshotFingerprint: syntheticRefSchema,
        authorityScopeRef: syntheticRefSchema,
        contextStatus: z.enum([
          "AVAILABLE",
          "DENIED",
          "UNAVAILABLE",
          "STALE",
          "INCOMPLETE",
          "UNSUPPORTED",
        ]),
      })
      .strict(),
    assessment: assessmentProviderResultSchema.nullable(),
    trace: z.array(syntheticDecisionTraceEntrySchema).min(1).max(64),
    syntheticOnly: z.literal(true),
  })
  .strict();

export type SyntheticAssessmentRequest = z.infer<
  typeof syntheticAssessmentRequestSchema
>;
export type SyntheticPolicyFixture = z.infer<
  typeof syntheticPolicyFixtureSchema
>;
export type AssessmentProviderResult = z.infer<
  typeof assessmentProviderResultSchema
>;
export type SyntheticDecisionRequest = z.infer<
  typeof syntheticDecisionRequestSchema
>;
export type SyntheticDecisionResult = z.infer<
  typeof syntheticDecisionResultSchema
>;
export type SyntheticDecisionOutcome = z.infer<
  typeof syntheticDecisionOutcomeSchema
>;
export type SyntheticPolicyEvaluation = z.infer<
  typeof syntheticPolicyEvaluationSchema
>;
