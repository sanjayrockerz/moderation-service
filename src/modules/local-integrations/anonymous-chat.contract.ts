import { z } from "zod";

export const anonymousChatCategorySchema = z.enum([
  "HARASSMENT",
  "HATE",
  "SEXUAL_CONTENT",
  "THREATS",
  "SPAM",
  "PRIVACY",
  "IMPERSONATION",
  "CHILD_SAFETY",
  "WELLBEING",
  "OTHER",
]);
const opaqueUuid = z.uuid();
export const anonymousChatReportSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    reportId: opaqueUuid,
    roomRef: opaqueUuid,
    messageRefs: z.array(opaqueUuid).max(100),
    category: anonymousChatCategorySchema,
    sourceRevision: z.literal(1),
  })
  .strict();
export type AnonymousChatReport = z.infer<typeof anonymousChatReportSchema>;

export const anonymousChatReadbackSchema = z
  .object({
    reportId: opaqueUuid,
    roomRef: opaqueUuid,
    caseId: opaqueUuid,
    decisionRevision: z.number().int().nonnegative().nullable(),
    outcome: z
      .enum(["RESPONSIBLE", "NOT_RESPONSIBLE", "INCONCLUSIVE"])
      .nullable(),
    findingId: opaqueUuid.nullable(),
    policyRef: opaqueUuid.nullable(),
    responsibleParty: z.literal("REPORTED_PARTY").nullable(),
    appealState: z.enum(["NONE", "OPEN", "UPHELD", "REVERSED", "MODIFIED"]),
  })
  .strict();
