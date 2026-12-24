import { CommunityReportInboxConflictError } from "../../src/modules/cases/application/community-report-inbox.port.js";
import type {
  CommunityReportInboxPort,
  CommunityReportInboxRecord,
} from "../../src/modules/cases/application/community-report-inbox.port.js";
import type { SyntheticCommunityReportHandoff } from "../../src/modules/cases/domain/community-report-handoff.js";

/** Explicit test-only inbox adapter; never registered in the application module. */
export class TestOnlyInMemoryCommunityReportInbox implements CommunityReportInboxPort {
  private readonly rows = new Map<string, CommunityReportInboxRecord>();
  private readonly deliveries = new Map<
    string,
    SyntheticCommunityReportHandoff
  >();

  async reserve(
    input: SyntheticCommunityReportHandoff,
  ): Promise<CommunityReportInboxRecord> {
    const prior =
      this.rows.get(input.eventRef) ??
      [...this.rows.values()].find((row) => row.reportRef === input.reportRef);
    if (
      prior &&
      (prior.eventRef !== input.eventRef ||
        prior.reportRef !== input.reportRef ||
        prior.communityRef !== input.communityRef)
    )
      throw new CommunityReportInboxConflictError();
    if (prior) return { ...prior, created: false };
    const row: CommunityReportInboxRecord = {
      ...input,
      occurredAt: new Date(input.occurredAt),
      status: "PENDING",
      created: true,
      caseKey: null,
      caseRevision: null,
      attempts: 0,
      nextAttemptAt: null,
    };
    this.rows.set(input.eventRef, row);
    this.deliveries.set(input.eventRef, input);
    return row;
  }

  async get(eventRef: string): Promise<CommunityReportInboxRecord | null> {
    const row = this.rows.get(eventRef);
    return row ? { ...row, created: false } : null;
  }

  async beginAttempt(eventRef: string): Promise<number | null> {
    const row = this.required(eventRef);
    if (
      row.status === "ACCEPTED" ||
      row.status === "TERMINAL_FAILURE" ||
      row.attempts >= 5
    )
      return null;
    const attempt = row.attempts + 1;
    this.rows.set(eventRef, {
      ...row,
      attempts: attempt,
      status: "PENDING",
      nextAttemptAt: null,
    });
    return attempt;
  }

  async accepted(
    eventRef: string,
    attempt: number,
    caseKey: string,
    caseRevision: number,
  ): Promise<boolean> {
    const row = this.required(eventRef);
    if (row.status === "ACCEPTED") return row.caseKey === caseKey;
    if (row.attempts !== attempt || row.status !== "PENDING") return false;
    this.rows.set(eventRef, {
      ...row,
      status: "ACCEPTED",
      caseKey,
      caseRevision,
      nextAttemptAt: null,
    });
    return true;
  }

  async retryableFailure(eventRef: string, attempt: number): Promise<boolean> {
    const row = this.required(eventRef);
    if (row.attempts !== attempt || row.status !== "PENDING") return false;
    this.rows.set(eventRef, {
      ...row,
      status: row.attempts >= 5 ? "TERMINAL_FAILURE" : "RETRYABLE_FAILURE",
      nextAttemptAt: new Date(0),
    });
    return true;
  }

  async terminalFailure(eventRef: string, attempt: number): Promise<boolean> {
    const row = this.required(eventRef);
    if (row.attempts !== attempt || row.status !== "PENDING") return false;
    this.rows.set(eventRef, { ...row, status: "TERMINAL_FAILURE" });
    return true;
  }

  async listDue(
    limit: number,
  ): Promise<readonly SyntheticCommunityReportHandoff[]> {
    return [...this.rows.values()]
      .filter(
        (row) => row.status === "PENDING" || row.status === "RETRYABLE_FAILURE",
      )
      .slice(0, Math.min(100, limit))
      .map((row) => this.deliveries.get(row.eventRef)!);
  }

  private required(eventRef: string): CommunityReportInboxRecord {
    const row = this.rows.get(eventRef);
    if (!row) throw new Error("Test inbox event not found");
    return row;
  }
}
