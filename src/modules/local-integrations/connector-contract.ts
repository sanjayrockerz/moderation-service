import { z } from "zod";
import { syntheticCommunityReportHandoffSchema } from "../cases/domain/community-report-handoff.js";
import { localReportSchema } from "./source-report.contract.js";
import { syntheticTransportReceiptSchema } from "./transport-receipts.service.js";

const base = {
  contractVersion: z.literal("1.0"),
  syntheticOnly: z.literal(true),
  requestRef: z
    .string()
    .regex(/^synthetic:connector-request:[a-z0-9][a-z0-9-]{0,70}$/),
};
export const syntheticConnectorRequestSchema = z
  .discriminatedUnion("track", [
    z
      .object({
        ...base,
        track: z.literal("anonymous-chat"),
        report: localReportSchema,
      })
      .strict(),
    z
      .object({
        ...base,
        track: z.literal("normal-dm"),
        report: localReportSchema,
      })
      .strict(),
    z
      .object({
        ...base,
        track: z.literal("normal-group-chat"),
        report: localReportSchema,
      })
      .strict(),
    z
      .object({
        ...base,
        track: z.literal("community-messaging"),
        report: localReportSchema,
      })
      .strict(),
    z
      .object({
        ...base,
        track: z.literal("community"),
        report: syntheticCommunityReportHandoffSchema,
      })
      .strict(),
    z
      .object({
        ...base,
        track: z.literal("realtime"),
        receipt: syntheticTransportReceiptSchema,
      })
      .strict(),
    z
      .object({
        ...base,
        track: z.literal("auth-profile"),
        operation: z.literal("CHECK_WORKLOAD"),
      })
      .strict(),
  ])
  .superRefine((value, ctx) => {
    if (
      "report" in value &&
      value.track !== "community" &&
      value.report.source !== value.track
    )
      ctx.addIssue({
        code: "custom",
        path: ["report", "source"],
        message: "Source mismatch",
      });
  });
export const syntheticConnectorResponseSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    syntheticOnly: z.literal(true),
    requestRef: base.requestRef,
    status: z.enum([
      "ACCEPTED",
      "DUPLICATE",
      "PENDING",
      "REJECTED",
      "INVALID",
      "UNAVAILABLE",
      "TERMINAL_FAILURE",
      "STALE",
      "INCOMPLETE_CONTEXT",
      "RECORDED",
    ]),
    caseKey: z
      .string()
      .regex(/^synthetic:case:[a-z0-9][a-z0-9-]{0,80}$/)
      .optional(),
  })
  .strict();
export type SyntheticConnectorRequest = z.infer<
  typeof syntheticConnectorRequestSchema
>;
export type SyntheticConnectorResponse = z.infer<
  typeof syntheticConnectorResponseSchema
>;
