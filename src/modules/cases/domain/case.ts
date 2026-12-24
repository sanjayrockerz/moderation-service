import { z } from "zod";
import {
  revisionSchema,
  subjectKindSchema,
} from "../../domain-contracts/domain/contracts.js";

const syntheticReferencePattern = /^synthetic:[a-z0-9][a-z0-9:._/-]{0,120}$/;

export const syntheticReferenceSchema = z
  .string()
  .regex(syntheticReferencePattern, "must be a synthetic test reference");
export const syntheticCaseKeySchema = z
  .string()
  .regex(
    /^synthetic:case:[a-z0-9][a-z0-9-]{0,80}$/,
    "must be a synthetic test case key",
  );

const syntheticRevisionSchema = revisionSchema.refine(
  (value) =>
    syntheticReferencePattern.test(value) && value !== "synthetic:unspecified",
  "must be a synthetic test revision",
);

export const syntheticCaseSubjectSchema = z
  .object({
    sourceSystem: z.literal("synthetic-test"),
    kind: subjectKindSchema,
    localId: syntheticReferenceSchema,
    revision: syntheticRevisionSchema.optional(),
  })
  .strict();

export const syntheticSourceReferenceSchema = z
  .object({
    sourceSystem: z.literal("synthetic-test"),
    recordType: syntheticReferenceSchema,
    localId: syntheticReferenceSchema,
    revision: syntheticRevisionSchema.optional(),
  })
  .strict();

export const syntheticEvidenceReferenceSchema = z
  .object({
    evidenceKey: syntheticReferenceSchema,
    referenceKind: z.literal("SOURCE_RECORD_REF"),
    source: syntheticSourceReferenceSchema,
  })
  .strict();

export const syntheticCaseCreateSchema = z
  .object({
    caseKey: syntheticCaseKeySchema,
    // This is the only locally authorized purpose. It is a test fixture value,
    // not an approved product purpose.
    purpose: z.literal("TEST_ONLY"),
    subjects: z.array(syntheticCaseSubjectSchema).max(32).default([]),
    sourceReferences: z
      .array(syntheticSourceReferenceSchema)
      .max(32)
      .default([]),
  })
  .strict()
  .superRefine((input, context) => {
    const subjectKeys = input.subjects.map((subject) =>
      [subject.kind, subject.localId, subject.revision ?? ""].join("|"),
    );
    if (new Set(subjectKeys).size !== subjectKeys.length) {
      context.addIssue({
        code: "custom",
        path: ["subjects"],
        message: "duplicate synthetic subjects are not allowed",
      });
    }
    const sourceKeys = input.sourceReferences.map((source) =>
      [source.recordType, source.localId, source.revision ?? ""].join("|"),
    );
    if (new Set(sourceKeys).size !== sourceKeys.length) {
      context.addIssue({
        code: "custom",
        path: ["sourceReferences"],
        message: "duplicate synthetic source references are not allowed",
      });
    }
  });

export const syntheticCasePurposeSchema = z.literal("TEST_ONLY");
export const syntheticCaseStatusSchema = z.enum(["OPEN", "CLOSED"]);
export const syntheticCaseRelationTypeSchema = z.enum([
  "DUPLICATE_OF",
  "RELATED_TO",
]);
export const syntheticCaseRelationSchema = z
  .object({
    relatedCaseKey: syntheticCaseKeySchema,
    relation: syntheticCaseRelationTypeSchema,
  })
  .strict();

export type SyntheticReference = z.infer<typeof syntheticReferenceSchema>;
export type SyntheticCaseKey = z.infer<typeof syntheticCaseKeySchema>;
export type SyntheticCaseSubject = z.infer<typeof syntheticCaseSubjectSchema>;
export type SyntheticSourceReference = z.infer<
  typeof syntheticSourceReferenceSchema
>;
export type SyntheticEvidenceReference = z.infer<
  typeof syntheticEvidenceReferenceSchema
>;
export type SyntheticCaseCreate = z.infer<typeof syntheticCaseCreateSchema>;
export type SyntheticCaseStatus = z.infer<typeof syntheticCaseStatusSchema>;
export type SyntheticCasePurpose = z.infer<typeof syntheticCasePurposeSchema>;
export type SyntheticCaseRelationType = z.infer<
  typeof syntheticCaseRelationTypeSchema
>;

export class CaseNotFoundError extends Error {
  constructor(caseKey: string) {
    super(`Synthetic case ${caseKey} was not found`);
    this.name = "CaseNotFoundError";
  }
}

export class CaseConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CaseConflictError";
  }
}

export class InvalidSyntheticCaseTransitionError extends Error {
  constructor(from: SyntheticCaseStatus, to: SyntheticCaseStatus) {
    super(`Synthetic case transition ${from} -> ${to} is not allowed`);
    this.name = "InvalidSyntheticCaseTransitionError";
  }
}

export class SyntheticCaseRelationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SyntheticCaseRelationError";
  }
}
