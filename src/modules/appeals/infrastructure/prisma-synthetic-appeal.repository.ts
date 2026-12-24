import type { Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import { syntheticAppealSchema } from "../domain/synthetic-appeal.js";
import type { SyntheticAppeal } from "../domain/synthetic-appeal.js";
import { SyntheticAppealConflictError } from "../application/synthetic-appeal.repository.js";
import type {
  SyntheticAppealRepository,
  SyntheticAppealVersion,
} from "../application/synthetic-appeal.repository.js";

type PersistedAppealAudit = {
  sequence: number;
  action: string;
  actorRef: string;
  outcome: string;
};

function assertAuditMatches(
  snapshotAudit: SyntheticAppeal["audit"],
  rows: readonly PersistedAppealAudit[],
): void {
  if (JSON.stringify(snapshotAudit) !== JSON.stringify(rows)) {
    throw new Error(
      "Synthetic appeal snapshot and append-only audit history diverged",
    );
  }
}

function assertLegalTransition(
  previous: SyntheticAppeal,
  next: SyntheticAppeal,
): void {
  const appended = next.audit.slice(previous.audit.length);
  const actions = appended.map((event) => event.action);
  const valid =
    previous.status === "SUBMITTED"
      ? next.status === "UNDER_REVIEW" &&
        actions.length === 1 &&
        actions[0] === "INDEPENDENT_REVIEW_ASSIGNED" &&
        appended[0]?.outcome === "ASSIGNED_TEST_ONLY" &&
        next.assignedReviewerRef !== null &&
        next.outcome === null &&
        next.correctiveRequest === null
      : previous.status === "UNDER_REVIEW"
        ? next.status === "RESOLVED" &&
          actions[0] === "APPEAL_RESOLVED" &&
          appended[0]?.actorRef === previous.assignedReviewerRef &&
          appended[0]?.outcome === next.outcome &&
          (next.correctiveRequest
            ? actions.length === 2 &&
              actions[1] === "CORRECTIVE_REQUEST_RECORDED" &&
              appended[1]?.actorRef === previous.assignedReviewerRef &&
              appended[1]?.outcome === "PENDING_OWNER_RECEIPT" &&
              next.correctiveRequest.status === "PENDING" &&
              next.outcome !== "UPHELD"
            : actions.length === 1 && next.outcome === "UPHELD")
        : previous.status === "RESOLVED" &&
          next.status === "RESOLVED" &&
          previous.correctiveRequest?.status === "PENDING" &&
          next.correctiveRequest !== null &&
          next.correctiveRequest.status !== "PENDING" &&
          actions.length === 1 &&
          actions[0] === "OWNER_RECEIPT_RECORDED" &&
          appended[0]?.outcome === next.correctiveRequest.status &&
          next.correctiveRequest.requestRef ===
            previous.correctiveRequest.requestRef &&
          next.correctiveRequest.receiptRef !== null &&
          next.correctiveRequest.receiptRef !==
            previous.correctiveRequest.receiptRef;
  if (!valid)
    throw new SyntheticAppealConflictError(
      "Synthetic appeal lifecycle transition is invalid",
    );
}

export class PrismaSyntheticAppealRepository implements SyntheticAppealRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: SyntheticAppeal): Promise<SyntheticAppealVersion> {
    const appeal = syntheticAppealSchema.parse(input);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<
        Array<{ locked: number }>
      >`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${appeal.appealId}, 0))) AS lock_result`;
      const existing = await tx.syntheticAppealLedger.findUnique({
        where: { appealId: appeal.appealId },
        select: {
          snapshot: true,
          revision: true,
          auditEvents: {
            orderBy: { sequence: "asc" },
            select: {
              sequence: true,
              action: true,
              actorRef: true,
              outcome: true,
            },
          },
        },
      });
      if (existing) {
        const stored = syntheticAppealSchema.parse(existing.snapshot);
        assertAuditMatches(stored.audit, existing.auditEvents);
        if (JSON.stringify(stored) !== JSON.stringify(appeal))
          throw new SyntheticAppealConflictError(
            "Appeal idempotency key was reused with different content",
          );
        return { appeal: stored, revision: existing.revision };
      }
      const row = await tx.syntheticAppealLedger.create({
        data: {
          appealId: appeal.appealId,
          decisionId: appeal.decisionId,
          requestRef: appeal.requestRef,
          appellantRef: appeal.appellantRef,
          originalReviewerRef: appeal.originalReviewerRef,
          assignedReviewerRef: appeal.assignedReviewerRef,
          status: appeal.status,
          snapshot: appeal as unknown as Prisma.InputJsonValue,
          auditEvents: {
            create: appeal.audit.map((event) => ({
              sequence: event.sequence,
              action: event.action,
              actorRef: event.actorRef,
              outcome: event.outcome,
            })),
          },
        },
        select: { snapshot: true, revision: true },
      });
      return {
        appeal: syntheticAppealSchema.parse(row.snapshot),
        revision: row.revision,
      };
    });
  }

  async get(appealId: string): Promise<SyntheticAppealVersion | null> {
    const row = await this.prisma.syntheticAppealLedger.findUnique({
      where: { appealId },
      select: {
        snapshot: true,
        revision: true,
        auditEvents: {
          orderBy: { sequence: "asc" },
          select: {
            sequence: true,
            action: true,
            actorRef: true,
            outcome: true,
          },
        },
      },
    });
    if (!row) return null;
    const appeal = syntheticAppealSchema.parse(row.snapshot);
    if (JSON.stringify(appeal.audit) !== JSON.stringify(row.auditEvents))
      throw new Error(
        "Synthetic appeal snapshot and append-only audit history diverged",
      );
    return { appeal, revision: row.revision };
  }

  async append(
    appealId: string,
    expectedRevision: number,
    input: SyntheticAppeal,
  ): Promise<SyntheticAppealVersion> {
    const next = syntheticAppealSchema.parse(input);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.syntheticAppealLedger.findUnique({
        where: { appealId },
        include: {
          auditEvents: {
            orderBy: { sequence: "asc" },
            select: {
              sequence: true,
              action: true,
              actorRef: true,
              outcome: true,
            },
          },
        },
      });
      if (!row)
        throw new SyntheticAppealConflictError(
          "Synthetic appeal was not found",
        );
      const previous = syntheticAppealSchema.parse(row.snapshot);
      assertAuditMatches(previous.audit, row.auditEvents);
      if (row.revision !== expectedRevision)
        throw new SyntheticAppealConflictError(
          "Synthetic appeal revision is stale",
        );
      if (
        next.appealId !== previous.appealId ||
        next.decisionId !== previous.decisionId ||
        next.requestRef !== previous.requestRef ||
        next.appellantRef !== previous.appellantRef ||
        next.originalReviewerRef !== previous.originalReviewerRef ||
        next.audit.length <= previous.audit.length ||
        JSON.stringify(next.audit.slice(0, previous.audit.length)) !==
          JSON.stringify(previous.audit)
      )
        throw new SyntheticAppealConflictError(
          "Appeal identity and prior audit history are immutable",
        );
      assertLegalTransition(previous, next);
      const changed = await tx.syntheticAppealLedger.updateMany({
        where: { id: row.id, revision: expectedRevision },
        data: {
          assignedReviewerRef: next.assignedReviewerRef,
          status: next.status,
          snapshot: next as unknown as Prisma.InputJsonValue,
          revision: { increment: 1 },
        },
      });
      if (changed.count !== 1)
        throw new SyntheticAppealConflictError(
          "Synthetic appeal revision changed concurrently",
        );
      await tx.syntheticAppealAuditEvent.createMany({
        data: next.audit.slice(previous.audit.length).map((event) => ({
          appealId: row.id,
          sequence: event.sequence,
          action: event.action,
          actorRef: event.actorRef,
          outcome: event.outcome,
        })),
      });
      return { appeal: next, revision: expectedRevision + 1 };
    });
  }
}
