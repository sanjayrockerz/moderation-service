import { z } from "zod";

const identifierPattern = /^[A-Za-z0-9][A-Za-z0-9._:@/-]{0,254}$/;
const namespacePattern = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/;

export const sourceSystemIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,62}$/);
export const opaqueIdentifierSchema = z.string().regex(identifierPattern);
export const revisionSchema = z.string().min(1).max(128);
export const SUPPORTED_CONTRACT_VERSIONS = ["1.0"] as const;
export const supportedContractVersionSchema = z.enum(
  SUPPORTED_CONTRACT_VERSIONS,
);

export const subjectKindSchema = z.enum([
  "CONTENT",
  "INTERACTION",
  "BEHAVIOR",
  "INDIVIDUAL_ACTOR",
  "COLLECTIVE_ENTITY",
]);

export const moderationSubjectSchema = z
  .object({
    sourceSystem: sourceSystemIdSchema,
    kind: subjectKindSchema,
    localId: opaqueIdentifierSchema,
    revision: revisionSchema.optional(),
  })
  .strict();

export const sourceIdentifierSchema = z
  .object({
    sourceSystem: sourceSystemIdSchema,
    recordType: opaqueIdentifierSchema,
    localId: opaqueIdentifierSchema,
    revision: revisionSchema.optional(),
  })
  .strict();

export const contextIdentifierSchema = z
  .object({
    ownerSystem: sourceSystemIdSchema,
    contextType: opaqueIdentifierSchema,
    localId: opaqueIdentifierSchema,
    revision: revisionSchema.optional(),
  })
  .strict();

const extensionPayloadSchema = z
  .record(z.string(), z.json())
  .superRefine((payload, context) => {
    let nodes = 0;
    let tooDeep = false;
    const pending: Array<{ value: unknown; depth: number }> = [
      { value: payload, depth: 0 },
    ];
    while (pending.length > 0) {
      const current = pending.pop()!;
      nodes += 1;
      if (nodes > 2_048) break;
      if (current.depth > 12) tooDeep = true;
      if (Array.isArray(current.value)) {
        for (const value of current.value)
          pending.push({ value, depth: current.depth + 1 });
      } else if (current.value && typeof current.value === "object") {
        for (const value of Object.values(current.value))
          pending.push({ value, depth: current.depth + 1 });
      }
    }
    const byteLength = Buffer.byteLength(JSON.stringify(payload), "utf8");
    if (byteLength > 16_384 || nodes > 2_048 || tooDeep) {
      context.addIssue({
        code: "custom",
        message: "Domain extension payload exceeds its bounded envelope",
      });
    }
  });

export const domainExtensionSchema = z
  .object({
    ownerSystem: sourceSystemIdSchema,
    namespace: z.string().regex(namespacePattern),
    schemaVersion: z.string().regex(/^v[1-9][0-9]*$/),
    payload: extensionPayloadSchema,
  })
  .strict();

export const findingOutcomeSchema = z.enum([
  "PRESENT",
  "ABSENT",
  "INDETERMINATE",
]);

export const assessmentStatusSchema = z.enum([
  "COMPLETE",
  "PARTIAL",
  "UNAVAILABLE",
  "FAILED",
]);

export const assessmentFindingSchema = z
  .object({
    categoryId: opaqueIdentifierSchema,
    outcome: findingOutcomeSchema,
    confidence: z.number().min(0).max(1).optional(),
    source: sourceIdentifierSchema,
  })
  .strict();

export const assessmentContractSchema = z
  .object({
    contractVersion: supportedContractVersionSchema,
    assessmentId: opaqueIdentifierSchema,
    subject: moderationSubjectSchema,
    contexts: z.array(contextIdentifierSchema).max(32),
    status: assessmentStatusSchema,
    findings: z.array(assessmentFindingSchema).max(256),
    assessedAt: z.string().datetime(),
    extensions: z.array(domainExtensionSchema).max(32).default([]),
  })
  .strict();

export type SourceSystemId = z.infer<typeof sourceSystemIdSchema>;
export type OpaqueIdentifier = z.infer<typeof opaqueIdentifierSchema>;
export type SubjectKind = z.infer<typeof subjectKindSchema>;
export type ModerationSubject = z.infer<typeof moderationSubjectSchema>;
export type SourceIdentifier = z.infer<typeof sourceIdentifierSchema>;
export type ContextIdentifier = z.infer<typeof contextIdentifierSchema>;
export type DomainExtension = z.infer<typeof domainExtensionSchema>;
export type AssessmentFinding = z.infer<typeof assessmentFindingSchema>;
export type AssessmentContract = z.infer<typeof assessmentContractSchema>;
