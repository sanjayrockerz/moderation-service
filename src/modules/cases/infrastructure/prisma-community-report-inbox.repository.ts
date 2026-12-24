import { createHash } from "node:crypto";
import type { Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import type { SyntheticCommunityReportHandoff } from "../domain/community-report-handoff.js";
import {
  syntheticCommunityReportHandoffSchema,
  toSyntheticCommunityReportCaseFromReferences,
} from "../domain/community-report-handoff.js";
import { CommunityReportInboxConflictError } from "../application/community-report-inbox.port.js";
import type {
  CommunityReportInboxPort,
  CommunityReportInboxRecord,
} from "../application/community-report-inbox.port.js";

const select = {
  sourceService: true,
  sourceEventType: true,
  sourceVersion: true,
  occurredAt: true,
  eventRef: true,
  reportRef: true,
  communityRef: true,
  status: true,
  caseKey: true,
  caseRevision: true,
  attempts: true,
  nextAttemptAt: true,
} satisfies Prisma.SyntheticCommunityReportInboxSelect;

export class PrismaCommunityReportInboxRepository implements CommunityReportInboxPort {
  constructor(private readonly prisma: PrismaService) {}

  async reserve(
    input: SyntheticCommunityReportHandoff,
  ): Promise<CommunityReportInboxRecord> {
    const parsed = syntheticCommunityReportHandoffSchema.parse(input);
    const semanticHash = createHash("sha256")
      .update(JSON.stringify(parsed))
      .digest("hex");
    const row = await this.prisma.$transaction(async (tx) => {
      for (const lockKey of [parsed.eventRef, parsed.reportRef].sort()) {
        await tx.$queryRaw<
          Array<{ locked: number }>
        >`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS lock_result`;
      }
      const existing = await tx.syntheticCommunityReportInbox.findFirst({
        where: {
          OR: [{ eventRef: parsed.eventRef }, { reportRef: parsed.reportRef }],
        },
        select: { ...select, semanticHash: true },
      });
      if (existing) {
        if (
          existing.eventRef !== parsed.eventRef ||
          existing.semanticHash !== semanticHash ||
          existing.communityRef !== parsed.communityRef
        )
          throw new CommunityReportInboxConflictError();
        return { ...existing, created: false };
      }
      const created = await tx.syntheticCommunityReportInbox.create({
        data: {
          sourceService: parsed.sourceService,
          sourceEventType: parsed.sourceEventType,
          sourceVersion: parsed.sourceVersion,
          occurredAt: new Date(parsed.occurredAt),
          eventRef: parsed.eventRef,
          reportRef: parsed.reportRef,
          communityRef: parsed.communityRef,
          semanticHash,
          events: { create: { attempt: 0, eventType: "RECEIVED" } },
        },
        select,
      });
      return { ...created, created: true };
    });
    return this.map(row);
  }

  async get(eventRef: string): Promise<CommunityReportInboxRecord | null> {
    const row = await this.prisma.syntheticCommunityReportInbox.findUnique({
      where: { eventRef },
      select: {
        ...select,
        caseRevision: true,
        attempts: true,
        nextAttemptAt: true,
      },
    });
    return row ? this.map({ ...row, created: false }) : null;
  }

  async beginAttempt(eventRef: string): Promise<number | null> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.syntheticCommunityReportInbox.findUniqueOrThrow({
        where: { eventRef },
        select: {
          id: true,
          attempts: true,
          status: true,
          leaseExpiresAt: true,
          eventRef: true,
          reportRef: true,
          communityRef: true,
        },
      });
      if (row.status === "ACCEPTED" || row.status === "TERMINAL_FAILURE")
        return null;
      if (row.leaseExpiresAt && row.leaseExpiresAt.getTime() > Date.now())
        return null;
      if (row.attempts >= 5) {
        const syntheticCase = toSyntheticCommunityReportCaseFromReferences({
          eventRef: row.eventRef,
          reportRef: row.reportRef,
          communityRef: row.communityRef,
        });
        const existingCase = await tx.syntheticCase.findUnique({
          where: { caseKey: syntheticCase.caseKey },
          select: { revision: true },
        });
        if (existingCase) {
          const reconciled = await tx.syntheticCommunityReportInbox.updateMany({
            where: { id: row.id, attempts: row.attempts, status: row.status },
            data: {
              status: "ACCEPTED",
              caseKey: syntheticCase.caseKey,
              caseRevision: existingCase.revision,
              nextAttemptAt: null,
              leaseExpiresAt: null,
              failureCode: null,
            },
          });
          if (reconciled.count === 1)
            await tx.syntheticCommunityReportInboxEvent.create({
              data: {
                inboxId: row.id,
                attempt: row.attempts,
                eventType: "ACCEPTED",
              },
            });
          return null;
        }
        const terminalized = await tx.syntheticCommunityReportInbox.updateMany({
          where: {
            id: row.id,
            attempts: row.attempts,
            status: row.status,
            OR: [
              { leaseExpiresAt: null },
              { leaseExpiresAt: { lte: new Date() } },
            ],
          },
          data: {
            status: "TERMINAL_FAILURE",
            failureCode: "RETRY_EXHAUSTED",
            nextAttemptAt: null,
            leaseExpiresAt: null,
          },
        });
        if (terminalized.count === 1) {
          await tx.syntheticCommunityReportInboxEvent.create({
            data: {
              inboxId: row.id,
              attempt: row.attempts,
              eventType: "TERMINAL_FAILURE",
              failureCode: "RETRY_EXHAUSTED",
            },
          });
        }
        return null;
      }
      const attempt = row.attempts + 1;
      const claimed = await tx.syntheticCommunityReportInbox.updateMany({
        where: { id: row.id, attempts: row.attempts, status: row.status },
        data: {
          attempts: { increment: 1 },
          status: "PENDING",
          nextAttemptAt: null,
          leaseExpiresAt: new Date(Date.now() + 30_000),
          failureCode: null,
        },
      });
      if (claimed.count !== 1) return null;
      await tx.syntheticCommunityReportInboxEvent.create({
        data: { inboxId: row.id, attempt, eventType: "ATTEMPTED" },
      });
      return attempt;
    });
  }

  async accepted(
    eventRef: string,
    attempt: number,
    caseKey: string,
    caseRevision: number,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.syntheticCommunityReportInbox.findUniqueOrThrow({
        where: { eventRef },
        select: { id: true, attempts: true, status: true, caseKey: true },
      });
      if (row.status === "ACCEPTED") {
        if (row.caseKey !== caseKey)
          throw new CommunityReportInboxConflictError();
        return true;
      }
      if (row.status === "TERMINAL_FAILURE") return false;
      const persistedCase = await tx.syntheticCase.findUnique({
        where: { caseKey },
        select: { revision: true },
      });
      if (!persistedCase || persistedCase.revision !== caseRevision)
        throw new Error(
          "Inbox acceptance requires a persisted case at the acknowledged revision",
        );
      const changed = await tx.syntheticCommunityReportInbox.updateMany({
        where: { id: row.id, attempts: attempt, status: "PENDING" },
        data: {
          status: "ACCEPTED",
          caseKey,
          caseRevision,
          nextAttemptAt: null,
          leaseExpiresAt: null,
          failureCode: null,
        },
      });
      if (changed.count !== 1) {
        const latest = await tx.syntheticCommunityReportInbox.findUniqueOrThrow(
          { where: { id: row.id }, select: { status: true, caseKey: true } },
        );
        if (latest.status === "ACCEPTED" && latest.caseKey === caseKey)
          return true;
        return false;
      }
      await tx.syntheticCommunityReportInboxEvent.create({
        data: { inboxId: row.id, attempt, eventType: "ACCEPTED" },
      });
      return true;
    });
  }

  async retryableFailure(
    eventRef: string,
    attempt: number,
    failureCode: string,
  ): Promise<boolean> {
    return this.fail(eventRef, attempt, failureCode, false);
  }

  async terminalFailure(
    eventRef: string,
    attempt: number,
    failureCode: string,
  ): Promise<boolean> {
    return this.fail(eventRef, attempt, failureCode, true);
  }

  private async fail(
    eventRef: string,
    attempt: number,
    failureCode: string,
    forceTerminal: boolean,
  ): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.syntheticCommunityReportInbox.findUniqueOrThrow({
        where: { eventRef },
        select: { id: true, attempts: true, status: true },
      });
      if (row.status === "ACCEPTED" || row.status === "TERMINAL_FAILURE")
        return false;
      if (row.attempts !== attempt || row.status !== "PENDING") return false;
      const terminal = forceTerminal || row.attempts >= 5;
      const delaySeconds = Math.min(60, 2 ** Math.max(0, row.attempts - 1));
      const nextAttemptAt = terminal
        ? null
        : new Date(Date.now() + delaySeconds * 1000);
      const changed = await tx.syntheticCommunityReportInbox.updateMany({
        where: { id: row.id, status: "PENDING", attempts: attempt },
        data: {
          status: terminal ? "TERMINAL_FAILURE" : "RETRYABLE_FAILURE",
          failureCode,
          nextAttemptAt,
          leaseExpiresAt: null,
        },
      });
      if (changed.count !== 1) return false;
      await tx.syntheticCommunityReportInboxEvent.create({
        data: {
          inboxId: row.id,
          attempt: row.attempts,
          eventType: terminal ? "TERMINAL_FAILURE" : "RETRY_SCHEDULED",
          failureCode,
        },
      });
      return true;
    });
  }

  async listDue(
    limit: number,
  ): Promise<readonly SyntheticCommunityReportHandoff[]> {
    const boundedLimit = Math.min(100, Math.max(1, Math.trunc(limit)));
    const rows = await this.prisma.syntheticCommunityReportInbox.findMany({
      where: {
        sourceService: "community-service",
        sourceEventType: "community.report.submitted",
        sourceVersion: "1.0",
        occurredAt: { not: null },
        status: { in: ["PENDING", "RETRYABLE_FAILURE"] },
        OR: [
          {
            status: "PENDING",
            OR: [
              { leaseExpiresAt: null },
              { leaseExpiresAt: { lte: new Date() } },
            ],
          },
          { status: "RETRYABLE_FAILURE", nextAttemptAt: { lte: new Date() } },
        ],
      },
      orderBy: { createdAt: "asc" },
      take: boundedLimit,
      select: {
        sourceService: true,
        sourceEventType: true,
        sourceVersion: true,
        occurredAt: true,
        eventRef: true,
        reportRef: true,
        communityRef: true,
      },
    });
    return rows.map((row) =>
      syntheticCommunityReportHandoffSchema.parse({
        contractVersion: "1.0",
        ...row,
        occurredAt: row.occurredAt!.toISOString(),
      }),
    );
  }

  private map(row: {
    sourceService: string | null;
    sourceEventType: string | null;
    sourceVersion: string | null;
    occurredAt: Date | null;
    eventRef: string;
    reportRef: string;
    communityRef: string;
    status: CommunityReportInboxRecord["status"];
    caseKey: string | null;
    caseRevision: number | null;
    attempts: number;
    nextAttemptAt: Date | null;
    created: boolean;
  }): CommunityReportInboxRecord {
    const noSourceMetadata =
      row.sourceService === null &&
      row.sourceEventType === null &&
      row.sourceVersion === null &&
      row.occurredAt === null;
    const currentSourceMetadata =
      row.sourceService === "community-service" &&
      row.sourceEventType === "community.report.submitted" &&
      row.sourceVersion === "1.0" &&
      row.occurredAt !== null;
    if (!noSourceMetadata && !currentSourceMetadata) {
      throw new Error("Persisted synthetic inbox source metadata is invalid");
    }
    return {
      sourceService: currentSourceMetadata ? "community-service" : null,
      sourceEventType: currentSourceMetadata
        ? "community.report.submitted"
        : null,
      sourceVersion: currentSourceMetadata ? "1.0" : null,
      occurredAt: row.occurredAt,
      eventRef: row.eventRef,
      reportRef: row.reportRef,
      communityRef: row.communityRef,
      status: row.status,
      created: row.created,
      caseKey: row.caseKey,
      caseRevision: row.caseRevision,
      attempts: row.attempts,
      nextAttemptAt: row.nextAttemptAt,
    };
  }
}
