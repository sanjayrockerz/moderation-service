import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { CaseConflictError } from "../domain/case.js";
import type { SyntheticCasePrincipal } from "./case-authorization.port.js";
import { CaseManagementService } from "./case-management.service.js";
import {
  syntheticCommunityReportHandoffSchema,
  syntheticReportIntakeResultSchema,
  toSyntheticCommunityReportCase,
} from "../domain/community-report-handoff.js";
import type { SyntheticReportIntakeResult } from "../domain/community-report-handoff.js";
import {
  COMMUNITY_REPORT_INBOX,
  CommunityReportInboxConflictError,
} from "./community-report-inbox.port.js";
import type { CommunityReportInboxPort } from "./community-report-inbox.port.js";
import { syntheticReferenceSchema } from "../domain/case.js";

@Injectable()
export class SyntheticCommunityReportIntakeService {
  constructor(
    @Inject(CaseManagementService)
    private readonly cases: CaseManagementService,
    @Inject(COMMUNITY_REPORT_INBOX)
    private readonly inbox: CommunityReportInboxPort,
  ) {}

  async accept(
    input: unknown,
    principal: SyntheticCasePrincipal,
  ): Promise<SyntheticReportIntakeResult> {
    const parsed = syntheticCommunityReportHandoffSchema.safeParse(input);
    if (!parsed.success) {
      return syntheticReportIntakeResultSchema.parse({
        status: "INVALID",
        fields: [
          ...new Set(parsed.error.issues.map((issue) => issue.path.join("."))),
        ].slice(0, 32),
        syntheticOnly: true,
      });
    }

    const caseInput = toSyntheticCommunityReportCase(parsed.data);
    try {
      await this.cases.assertCanCreate(caseInput.caseKey, principal);
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      return { status: "UNAVAILABLE", retryable: true, syntheticOnly: true };
    }

    let reserved;
    try {
      reserved = await this.inbox.reserve(parsed.data);
    } catch (error) {
      if (error instanceof CommunityReportInboxConflictError) {
        return {
          status: "REJECTED",
          reason: "IDEMPOTENCY_CONFLICT",
          syntheticOnly: true,
        };
      }
      return { status: "UNAVAILABLE", retryable: true, syntheticOnly: true };
    }

    if (reserved.status === "ACCEPTED") {
      if (reserved.caseKey === null || reserved.caseRevision === null) {
        return { status: "UNAVAILABLE", retryable: false, syntheticOnly: true };
      }
      return {
        status: "DUPLICATE",
        caseKey: reserved.caseKey,
        caseRevision: reserved.caseRevision,
        syntheticOnly: true,
      };
    }
    if (reserved.status === "TERMINAL_FAILURE") {
      return {
        status: "TERMINAL_FAILURE",
        intakeRef: parsed.data.eventRef,
        failureCode: "RETRY_EXHAUSTED",
        syntheticOnly: true,
      };
    }
    if (
      reserved.nextAttemptAt &&
      reserved.nextAttemptAt.getTime() > Date.now()
    ) {
      return {
        status: "PENDING",
        intakeRef: parsed.data.eventRef,
        syntheticOnly: true,
      };
    }

    let claimedAttempt: number | null = null;
    try {
      const claimed = await this.inbox.beginAttempt(parsed.data.eventRef);
      if (!claimed) {
        const latest = await this.inbox.get(parsed.data.eventRef);
        if (
          latest?.status === "ACCEPTED" &&
          latest.caseKey &&
          latest.caseRevision
        ) {
          return {
            status: "DUPLICATE",
            caseKey: latest.caseKey,
            caseRevision: latest.caseRevision,
            syntheticOnly: true,
          };
        }
        if (latest?.status === "TERMINAL_FAILURE") {
          return {
            status: "TERMINAL_FAILURE",
            intakeRef: parsed.data.eventRef,
            failureCode: "RETRY_EXHAUSTED",
            syntheticOnly: true,
          };
        }
        return {
          status: "PENDING",
          intakeRef: parsed.data.eventRef,
          syntheticOnly: true,
        };
      }
      claimedAttempt = claimed;
      const record = await this.cases.create(caseInput, principal);
      const acknowledged = await this.inbox.accepted(
        parsed.data.eventRef,
        claimedAttempt,
        record.caseKey,
        record.revision,
      );
      if (!acknowledged) {
        const latest = await this.inbox.get(parsed.data.eventRef);
        if (
          latest?.status === "ACCEPTED" &&
          latest.caseKey &&
          latest.caseRevision
        ) {
          return {
            status: "DUPLICATE",
            caseKey: latest.caseKey,
            caseRevision: latest.caseRevision,
            syntheticOnly: true,
          };
        }
        if (latest?.status === "TERMINAL_FAILURE") {
          return {
            status: "TERMINAL_FAILURE",
            intakeRef: parsed.data.eventRef,
            failureCode: "RETRY_EXHAUSTED",
            syntheticOnly: true,
          };
        }
        return {
          status: "PENDING",
          intakeRef: parsed.data.eventRef,
          syntheticOnly: true,
        };
      }
      return syntheticReportIntakeResultSchema.parse({
        status: "ACCEPTED",
        caseKey: record.caseKey,
        caseRevision: record.revision,
        syntheticOnly: true,
      });
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      if (error instanceof CaseConflictError) {
        const terminalized = await this.inbox.terminalFailure(
          parsed.data.eventRef,
          claimedAttempt!,
          "CASE_IDEMPOTENCY_CONFLICT",
        );
        if (terminalized) {
          return {
            status: "REJECTED",
            reason: "IDEMPOTENCY_CONFLICT",
            syntheticOnly: true,
          };
        }
        const latest = await this.inbox.get(parsed.data.eventRef);
        if (
          latest?.status === "ACCEPTED" &&
          latest.caseKey &&
          latest.caseRevision
        ) {
          return {
            status: "DUPLICATE",
            caseKey: latest.caseKey,
            caseRevision: latest.caseRevision,
            syntheticOnly: true,
          };
        }
        return {
          status: "PENDING",
          intakeRef: parsed.data.eventRef,
          syntheticOnly: true,
        };
      }
      try {
        if (claimedAttempt === null)
          return {
            status: "UNAVAILABLE",
            retryable: true,
            syntheticOnly: true,
          };
        const scheduled = await this.inbox.retryableFailure(
          parsed.data.eventRef,
          claimedAttempt,
          "PROCESSING_UNAVAILABLE",
        );
        if (!scheduled) {
          const latest = await this.inbox.get(parsed.data.eventRef);
          if (
            latest?.status === "ACCEPTED" &&
            latest.caseKey &&
            latest.caseRevision
          ) {
            return {
              status: "DUPLICATE",
              caseKey: latest.caseKey,
              caseRevision: latest.caseRevision,
              syntheticOnly: true,
            };
          }
          return {
            status: "PENDING",
            intakeRef: parsed.data.eventRef,
            syntheticOnly: true,
          };
        }
      } catch {
        // The durable PENDING row remains recoverable by a later delivery.
      }
      return { status: "UNAVAILABLE", retryable: true, syntheticOnly: true };
    }
  }

  async status(eventRefInput: unknown, principal: SyntheticCasePrincipal) {
    if (
      !principal ||
      !["SYNTHETIC_ADMIN", "SYNTHETIC_REVIEWER", "SYNTHETIC_OBSERVER"].includes(
        principal.role,
      )
    ) {
      throw new ForbiddenException("Synthetic report status access denied");
    }
    const eventRef = syntheticReferenceSchema.parse(eventRefInput);
    const item = await this.inbox.get(eventRef);
    if (!item) return null;
    return {
      sourceService: item.sourceService,
      sourceEventType: item.sourceEventType,
      sourceVersion: item.sourceVersion,
      occurredAt: item.occurredAt?.toISOString() ?? null,
      eventRef: item.eventRef,
      reportRef: item.reportRef,
      communityRef: item.communityRef,
      status: item.status,
      attempts: item.attempts,
      nextAttemptAt: item.nextAttemptAt?.toISOString() ?? null,
      caseKey: item.caseKey,
      caseRevision: item.caseRevision,
      syntheticOnly: true as const,
    };
  }

  async retryDue(
    principal: SyntheticCasePrincipal,
    limit = 25,
  ): Promise<{ attempted: number }> {
    if (!principal || principal.role !== "SYNTHETIC_ADMIN") {
      throw new ForbiddenException("Synthetic report retry is admin-only");
    }
    const due = await this.inbox.listDue(limit);
    let attempted = 0;
    for (const item of due) {
      const before = await this.inbox.get(item.eventRef);
      await this.accept(item, principal);
      const after = await this.inbox.get(item.eventRef);
      if (before && after && after.attempts > before.attempts) attempted += 1;
    }
    return { attempted };
  }
}
