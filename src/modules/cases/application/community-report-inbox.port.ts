import type { SyntheticCommunityReportHandoff } from "../domain/community-report-handoff.js";

export const COMMUNITY_REPORT_INBOX = Symbol("COMMUNITY_REPORT_INBOX");

export type CommunityReportInboxStatus =
  "PENDING" | "RETRYABLE_FAILURE" | "ACCEPTED" | "TERMINAL_FAILURE";
export interface CommunityReportInboxRecord {
  readonly sourceService: "community-service" | null;
  readonly sourceEventType: "community.report.submitted" | null;
  readonly sourceVersion: "1.0" | null;
  readonly occurredAt: Date | null;
  readonly eventRef: string;
  readonly reportRef: string;
  readonly communityRef: string;
  readonly status: CommunityReportInboxStatus;
  readonly created: boolean;
  readonly caseKey: string | null;
  readonly caseRevision: number | null;
  readonly attempts: number;
  readonly nextAttemptAt: Date | null;
}

export interface CommunityReportInboxPort {
  reserve(
    input: SyntheticCommunityReportHandoff,
  ): Promise<CommunityReportInboxRecord>;
  beginAttempt(eventRef: string): Promise<number | null>;
  accepted(
    eventRef: string,
    attempt: number,
    caseKey: string,
    caseRevision: number,
  ): Promise<boolean>;
  retryableFailure(
    eventRef: string,
    attempt: number,
    failureCode: string,
  ): Promise<boolean>;
  terminalFailure(
    eventRef: string,
    attempt: number,
    failureCode: string,
  ): Promise<boolean>;
  get(eventRef: string): Promise<CommunityReportInboxRecord | null>;
  listDue(limit: number): Promise<readonly SyntheticCommunityReportHandoff[]>;
}

export class CommunityReportInboxConflictError extends Error {
  constructor() {
    super("Synthetic report reference conflicts with an existing inbox event");
  }
}
