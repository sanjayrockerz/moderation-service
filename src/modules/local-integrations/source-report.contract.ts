import { z } from "zod";

export const localSourceOperations = {
  "anonymous-chat": "PROCESS_ANONYMOUS_CHAT_REPORT",
  "normal-dm": "PROCESS_DM_REPORT",
  "normal-group-chat": "PROCESS_GROUP_REPORT",
  "community-messaging": "PROCESS_COMMUNITY_MESSAGE_REPORT",
  realtime: "RECEIVE_REALTIME_RECEIPT",
} as const;

export const localSourceSchema = z.enum([
  "anonymous-chat",
  "normal-dm",
  "normal-group-chat",
  "community-messaging",
  "realtime",
]);
export type LocalSource = z.infer<typeof localSourceSchema>;
export const reportSourceSchema = localSourceSchema.exclude(["realtime"]);
export type ReportSource = z.infer<typeof reportSourceSchema>;
export const localOperationSchema = z.enum([
  "PROCESS_COMMUNITY_REPORT",
  "PROCESS_ANONYMOUS_CHAT_REPORT",
  "REVIEW_ANONYMOUS_CHAT_CASE",
  "DECIDE_ANONYMOUS_CHAT_APPEAL",
  "PROCESS_DM_REPORT",
  "PROCESS_GROUP_REPORT",
  "PROCESS_COMMUNITY_MESSAGE_REPORT",
  "RECEIVE_REALTIME_RECEIPT",
]);
const ref = (prefix: string) =>
  z
    .string()
    .regex(new RegExp("^synthetic:" + prefix + ":[a-z0-9][a-z0-9-]{0,70}$"));
const scopes: Record<ReportSource, string> = {
  "anonymous-chat": "anonymous-session",
  "normal-dm": "dm-conversation",
  "normal-group-chat": "chat-group",
  "community-messaging": "community-channel",
};

export const localReportSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    syntheticOnly: z.literal(true),
    source: reportSourceSchema,
    reportRef: ref("source-report"),
    scopeRef: ref("anonymous-session")
      .or(ref("dm-conversation"))
      .or(ref("chat-group"))
      .or(ref("community-channel")),
    messageRef: ref("source-message").optional(),
    revision: ref("revision").optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (!value.scopeRef.startsWith("synthetic:" + scopes[value.source] + ":")) {
      ctx.addIssue({
        code: "custom",
        path: ["scopeRef"],
        message: "source scope mismatch",
      });
    }
  });
export type LocalReport = z.infer<typeof localReportSchema>;

/** Synthetic fixture authority. No source lookup or identity resolution occurs. */
export const localScopeFixtures: Readonly<
  Record<
    ReportSource,
    {
      scopeRef: string;
      messageRef: string;
      revision: string;
      active: boolean;
    }
  >
> = {
  "anonymous-chat": {
    scopeRef: "synthetic:anonymous-session:one",
    messageRef: "synthetic:source-message:anonymous",
    revision: "synthetic:revision:one",
    active: true,
  },
  "normal-dm": {
    scopeRef: "synthetic:dm-conversation:one",
    messageRef: "synthetic:source-message:dm",
    revision: "synthetic:revision:one",
    active: true,
  },
  "normal-group-chat": {
    scopeRef: "synthetic:chat-group:one",
    messageRef: "synthetic:source-message:group",
    revision: "synthetic:revision:one",
    active: true,
  },
  "community-messaging": {
    scopeRef: "synthetic:community-channel:one",
    messageRef: "synthetic:source-message:channel",
    revision: "synthetic:revision:one",
    active: true,
  },
};

// Explicit synthetic failure fixtures exercise fail-closed behavior without source lookups.
const localReferenceFailures = [
  {
    source: "anonymous-chat",
    scopeRef: "synthetic:anonymous-session:expired",
    messageRef: "synthetic:source-message:anonymous",
    status: "STALE",
  },
  {
    source: "normal-dm",
    scopeRef: "synthetic:dm-conversation:one",
    messageRef: "synthetic:source-message:deleted-dm",
    status: "STALE",
  },
  {
    source: "normal-group-chat",
    scopeRef: "synthetic:chat-group:unavailable",
    messageRef: "synthetic:source-message:group",
    status: "UNAVAILABLE",
  },
] as const;

export function checkLocalReference(
  report: LocalReport,
): "AVAILABLE" | "DENIED" | "STALE" | "UNAVAILABLE" {
  const failure = localReferenceFailures.find(
    (item) =>
      item.source === report.source &&
      item.scopeRef === report.scopeRef &&
      item.messageRef === report.messageRef,
  );
  if (failure) return failure.status;
  const fixture = localScopeFixtures[report.source];
  if (
    report.scopeRef !== fixture.scopeRef ||
    (report.messageRef !== undefined &&
      report.messageRef !== fixture.messageRef)
  )
    return "DENIED";
  if (
    !fixture.active ||
    (report.revision !== undefined && report.revision !== fixture.revision)
  )
    return "STALE";
  return "AVAILABLE";
}
