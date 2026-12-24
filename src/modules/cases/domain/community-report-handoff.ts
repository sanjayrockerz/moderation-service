import { createHash } from "node:crypto";
import { BadRequestException } from "@nestjs/common";
import { z } from "zod";
import { syntheticReferenceSchema, type SyntheticCaseCreate } from "./case.js";

/**
 * Local synthetic contract only. It deliberately has no reporter, reason,
 * description, evidence, or source-content fields. It is not the Community
 * production outbox contract.
 */
export const syntheticCommunityReportHandoffSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    sourceService: z.literal("community-service"),
    sourceEventType: z.literal("community.report.submitted"),
    sourceVersion: z.literal("1.0"),
    occurredAt: z.iso.datetime(),
    eventRef: syntheticReferenceSchema.regex(/^synthetic:event:/),
    reportRef: syntheticReferenceSchema.regex(/^synthetic:community-report:/),
    communityRef: syntheticReferenceSchema.regex(/^synthetic:community:/),
  })
  .strict();

export type SyntheticCommunityReportHandoff = z.infer<
  typeof syntheticCommunityReportHandoffSchema
>;

export const syntheticReportIntakeResultSchema = z.discriminatedUnion(
  "status",
  [
    z
      .object({
        status: z.literal("ACCEPTED"),
        caseKey: syntheticReferenceSchema,
        caseRevision: z.number().int().positive(),
        syntheticOnly: z.literal(true),
      })
      .strict(),
    z
      .object({
        status: z.literal("DUPLICATE"),
        caseKey: syntheticReferenceSchema,
        caseRevision: z.number().int().positive(),
        syntheticOnly: z.literal(true),
      })
      .strict(),
    z
      .object({
        status: z.literal("REJECTED"),
        reason: z.literal("IDEMPOTENCY_CONFLICT"),
        syntheticOnly: z.literal(true),
      })
      .strict(),
    z
      .object({
        status: z.literal("PENDING"),
        intakeRef: syntheticReferenceSchema,
        syntheticOnly: z.literal(true),
      })
      .strict(),
    z
      .object({
        status: z.literal("UNAVAILABLE"),
        retryable: z.boolean(),
        syntheticOnly: z.literal(true),
      })
      .strict(),
    z
      .object({
        status: z.literal("TERMINAL_FAILURE"),
        intakeRef: syntheticReferenceSchema,
        failureCode: z.string().regex(/^[A-Z][A-Z0-9_]{1,63}$/),
        syntheticOnly: z.literal(true),
      })
      .strict(),
    z
      .object({
        status: z.literal("INVALID"),
        fields: z.array(z.string().max(100)).max(32),
        syntheticOnly: z.literal(true),
      })
      .strict(),
  ],
);

export type SyntheticReportIntakeResult = z.infer<
  typeof syntheticReportIntakeResultSchema
>;

export const syntheticCommunityReportReferencesSchema = z
  .object({
    eventRef: syntheticReferenceSchema.regex(/^synthetic:event:/),
    reportRef: syntheticReferenceSchema.regex(/^synthetic:community-report:/),
    communityRef: syntheticReferenceSchema.regex(/^synthetic:community:/),
  })
  .strict();

export function toSyntheticCommunityReportCase(
  value: unknown,
): SyntheticCaseCreate {
  const parsed = syntheticCommunityReportHandoffSchema.safeParse(value);
  if (!parsed.success) {
    throw new BadRequestException({
      message: "Synthetic Community report handoff is invalid",
      fields: parsed.error.issues.map((issue) => issue.path.join(".")),
    });
  }
  return createSyntheticCommunityReportCase(parsed.data);
}

/**
 * Retry recovery may only have persisted synthetic references for rows created
 * before provenance columns existed. It can recover deterministic case
 * identity from those references without manufacturing source metadata.
 */
export function toSyntheticCommunityReportCaseFromReferences(
  value: unknown,
): SyntheticCaseCreate {
  const parsed = syntheticCommunityReportReferencesSchema.safeParse(value);
  if (!parsed.success) {
    throw new BadRequestException({
      message: "Persisted synthetic Community references are invalid",
      fields: parsed.error.issues.map((issue) => issue.path.join(".")),
    });
  }
  return createSyntheticCommunityReportCase(parsed.data);
}

function createSyntheticCommunityReportCase(references: {
  eventRef: string;
  reportRef: string;
  communityRef: string;
}): SyntheticCaseCreate {
  const key = createHash("sha256")
    .update(references.reportRef)
    .digest("hex")
    .slice(0, 32);

  return {
    caseKey: "synthetic:case:" + key,
    purpose: "TEST_ONLY",
    subjects: [],
    sourceReferences: [
      {
        sourceSystem: "synthetic-test",
        recordType: "synthetic:community-event:v1",
        localId: references.eventRef,
      },
      {
        sourceSystem: "synthetic-test",
        recordType: "synthetic:community-report:v1",
        localId: references.reportRef,
      },
      {
        sourceSystem: "synthetic-test",
        recordType: "synthetic:community:v1",
        localId: references.communityRef,
      },
    ],
  };
}
