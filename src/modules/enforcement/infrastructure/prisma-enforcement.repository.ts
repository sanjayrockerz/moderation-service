import type { Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import {
  assertEnforcementTransition,
  EnforcementConflictError,
  EnforcementNotFoundError,
  SYNTHETIC_MAX_ATTEMPTS,
} from "../domain/operation.js";
import type {
  SyntheticEnforcementOperationCreate,
  SyntheticEnforcementReceiptInput,
  SyntheticEnforcementStatus,
  SyntheticOperationKey,
} from "../domain/operation.js";
import type {
  EnforcementAction,
  EnforcementAuditAction,
  EnforcementAuditRecord,
  EnforcementMetricsSnapshot,
  EnforcementOperationRecord,
  EnforcementReceiptRecord,
  EnforcementRepository,
} from "../application/enforcement.repository.js";

const includeOperation = {
  receipts: { orderBy: [{ recordedAt: "asc" }, { id: "asc" }] },
  auditEvents: { orderBy: [{ occurredAt: "asc" }, { id: "asc" }] },
} satisfies Prisma.SyntheticEnforcementOperationInclude;

type DatabaseOperation = Prisma.SyntheticEnforcementOperationGetPayload<{
  include: typeof includeOperation;
}>;

function mapReceipt(
  row: DatabaseOperation["receipts"][number],
  idempotencyKey: SyntheticOperationKey,
): EnforcementReceiptRecord {
  return {
    id: row.id,
    operationId: row.operationId,
    receiptKey:
      row.receiptKey as SyntheticEnforcementReceiptInput["receiptKey"],
    idempotencyKey,
    attemptNumber: row.attemptNumber,
    adapterDomain: row.adapterDomain,
    outcome: row.outcome,
    observedGeneration: row.observedGeneration,
    effectReference: row.effectReference as
      SyntheticEnforcementReceiptInput["effectReference"] | null,
    stateApplied: row.stateApplied,
    recordedAt: row.recordedAt,
    syntheticOnly: true,
  };
}

function mapAudit(
  row: DatabaseOperation["auditEvents"][number],
): EnforcementAuditRecord {
  return {
    id: row.id,
    operationId: row.operationId,
    idempotencyKey: row.idempotencyKey as SyntheticOperationKey,
    action: row.action,
    attemptedAction: row.attemptedAction,
    actorReference:
      row.actorReference as EnforcementAuditRecord["actorReference"],
    receiptKey: row.receiptKey as EnforcementAuditRecord["receiptKey"],
    outcome: row.outcome,
    occurredAt: row.occurredAt,
    syntheticOnly: true,
  };
}

function mapOperation(row: DatabaseOperation): EnforcementOperationRecord {
  return {
    id: row.id,
    idempotencyKey: row.idempotencyKey as SyntheticOperationKey,
    domain: row.domain,
    action: row.action,
    scope: row.scope,
    targetReference:
      row.targetReference as EnforcementOperationRecord["targetReference"],
    decisionReference:
      row.decisionReference as EnforcementOperationRecord["decisionReference"],
    policyVersionReference:
      row.policyVersionReference as EnforcementOperationRecord["policyVersionReference"],
    expectedGeneration: row.expectedGeneration,
    status: row.status,
    attemptCount: row.attemptCount,
    retryAt: row.retryAt,
    supersededByKey: row.supersededByKey as SyntheticOperationKey | null,
    revision: row.revision,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    syntheticOnly: true,
    receipts: row.receipts.map((receipt) =>
      mapReceipt(receipt, row.idempotencyKey as SyntheticOperationKey),
    ),
    auditEvents: row.auditEvents.map(mapAudit),
  };
}

function sameInput(
  row: DatabaseOperation,
  input: SyntheticEnforcementOperationCreate,
): boolean {
  return (
    row.domain === input.domain &&
    row.action === input.action &&
    row.scope === input.scope &&
    row.targetReference === input.targetReference &&
    row.decisionReference === input.decisionReference &&
    row.policyVersionReference === input.policyVersionReference &&
    row.expectedGeneration === input.expectedGeneration
  );
}

export class PrismaEnforcementRepository implements EnforcementRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(
    input: SyntheticEnforcementOperationCreate,
    actorReference: string,
  ): Promise<EnforcementOperationRecord> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockKeys(tx, [input.idempotencyKey]);
      const existing = await tx.syntheticEnforcementOperation.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
        include: includeOperation,
      });
      if (existing) {
        if (!sameInput(existing, input)) {
          throw new EnforcementConflictError(
            "Idempotency key already names a different operation",
          );
        }
        await this.audit(
          tx,
          existing.id,
          input.idempotencyKey,
          "OPERATION_CREATE_REPLAY",
          actorReference,
          null,
          "ALLOWED",
        );
        return mapOperation(
          await tx.syntheticEnforcementOperation.findUniqueOrThrow({
            where: { id: existing.id },
            include: includeOperation,
          }),
        );
      }
      const row = await tx.syntheticEnforcementOperation.create({
        data: {
          idempotencyKey: input.idempotencyKey,
          domain: input.domain,
          action: input.action,
          scope: input.scope,
          targetReference: input.targetReference,
          decisionReference: input.decisionReference,
          policyVersionReference: input.policyVersionReference,
          expectedGeneration: input.expectedGeneration,
          syntheticOnly: true,
        },
      });
      await this.audit(
        tx,
        row.id,
        input.idempotencyKey,
        "OPERATION_CREATED",
        actorReference,
        null,
        "ALLOWED",
      );
      return mapOperation(
        await tx.syntheticEnforcementOperation.findUniqueOrThrow({
          where: { id: row.id },
          include: includeOperation,
        }),
      );
    });
  }

  get(
    key: SyntheticOperationKey,
    actorReference: string,
  ): Promise<EnforcementOperationRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.syntheticEnforcementOperation.findUnique({
        where: { idempotencyKey: key },
      });
      await this.audit(
        tx,
        row?.id ?? null,
        key,
        "OPERATION_READ",
        actorReference,
        null,
        "ALLOWED",
      );
      if (!row) return null;
      return mapOperation(
        await tx.syntheticEnforcementOperation.findUniqueOrThrow({
          where: { id: row.id },
          include: includeOperation,
        }),
      );
    });
  }

  async beginAttempt(
    key: SyntheticOperationKey,
    actorReference: string,
    now: Date,
  ): Promise<EnforcementOperationRecord> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.findAndLock(tx, key);
      if (row.attemptCount >= SYNTHETIC_MAX_ATTEMPTS) {
        throw new EnforcementConflictError("Synthetic attempt limit reached");
      }
      if (
        row.status !== "PENDING" &&
        row.status !== "PARTIALLY_APPLIED" &&
        row.status !== "FAILED"
      ) {
        throw new EnforcementConflictError("Operation is not runnable");
      }
      if (row.status !== "PENDING" && (!row.retryAt || row.retryAt > now)) {
        throw new EnforcementConflictError("Operation retry is not due");
      }
      assertEnforcementTransition(row.status, "IN_PROGRESS");
      const updated = await tx.syntheticEnforcementOperation.update({
        where: { id: row.id },
        data: {
          status: "IN_PROGRESS",
          attemptCount: { increment: 1 },
          retryAt: null,
          revision: { increment: 1 },
        },
      });
      await this.audit(
        tx,
        row.id,
        key,
        "ATTEMPT_STARTED",
        actorReference,
        null,
        "ALLOWED",
      );
      return mapOperation(
        await tx.syntheticEnforcementOperation.findUniqueOrThrow({
          where: { id: updated.id },
          include: includeOperation,
        }),
      );
    });
  }

  async recordReceipt(
    receipt: SyntheticEnforcementReceiptInput,
    actorReference: string,
  ): Promise<EnforcementOperationRecord> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.findAndLock(tx, receipt.idempotencyKey);
      if (row.domain !== receipt.adapterDomain) {
        throw new EnforcementConflictError(
          "Adapter receipt domain does not match operation",
        );
      }
      const priorReceipt = await tx.syntheticEnforcementReceipt.findUnique({
        where: { receiptKey: receipt.receiptKey },
      });
      if (priorReceipt) {
        const same =
          priorReceipt.operationId === row.id &&
          priorReceipt.attemptNumber === receipt.attemptNumber &&
          priorReceipt.outcome === receipt.outcome &&
          priorReceipt.observedGeneration === receipt.observedGeneration &&
          priorReceipt.effectReference === receipt.effectReference;
        if (!same)
          throw new EnforcementConflictError(
            "Receipt key was reused with different content",
          );
        await this.audit(
          tx,
          row.id,
          receipt.idempotencyKey,
          "RECEIPT_IGNORED",
          actorReference,
          receipt.receiptKey,
          "ALLOWED",
        );
        return mapOperation(
          await tx.syntheticEnforcementOperation.findUniqueOrThrow({
            where: { id: row.id },
            include: includeOperation,
          }),
        );
      }
      if (receipt.attemptNumber > row.attemptCount) {
        throw new EnforcementConflictError(
          "Receipt refers to a future attempt",
        );
      }
      const applyToState =
        receipt.attemptNumber === row.attemptCount &&
        row.status === "IN_PROGRESS";
      const nextStatus = this.statusForReceipt(receipt.outcome);
      if (
        applyToState &&
        ((receipt.outcome === "APPLIED" &&
          receipt.observedGeneration !== row.expectedGeneration + 1) ||
          (receipt.outcome === "STALE" &&
            receipt.observedGeneration === row.expectedGeneration) ||
          (receipt.outcome === "PARTIALLY_APPLIED" &&
            (receipt.effectReference === null ||
              receipt.observedGeneration !== row.expectedGeneration)) ||
          (receipt.outcome === "FAILED" && receipt.effectReference !== null))
      ) {
        throw new EnforcementConflictError(
          "Synthetic receipt effect or generation mismatch",
        );
      }
      if (applyToState) assertEnforcementTransition(row.status, nextStatus);
      await tx.syntheticEnforcementReceipt.create({
        data: {
          operationId: row.id,
          receiptKey: receipt.receiptKey,
          attemptNumber: receipt.attemptNumber,
          adapterDomain: receipt.adapterDomain,
          outcome: receipt.outcome,
          observedGeneration: receipt.observedGeneration,
          effectReference: receipt.effectReference,
          stateApplied: applyToState,
          syntheticOnly: true,
        },
      });
      if (applyToState) {
        await tx.syntheticEnforcementOperation.update({
          where: { id: row.id },
          data: {
            status: nextStatus,
            retryAt: null,
            revision: { increment: 1 },
          },
        });
      }
      await this.audit(
        tx,
        row.id,
        receipt.idempotencyKey,
        applyToState ? "RECEIPT_RECORDED" : "RECEIPT_IGNORED",
        actorReference,
        receipt.receiptKey,
        "ALLOWED",
      );
      return mapOperation(
        await tx.syntheticEnforcementOperation.findUniqueOrThrow({
          where: { id: row.id },
          include: includeOperation,
        }),
      );
    });
  }

  async scheduleRetry(
    key: SyntheticOperationKey,
    retryAt: Date,
    actorReference: string,
    now: Date,
  ): Promise<EnforcementOperationRecord> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.findAndLock(tx, key);
      if (row.attemptCount >= SYNTHETIC_MAX_ATTEMPTS) {
        throw new EnforcementConflictError("Synthetic attempt limit reached");
      }
      if (row.status !== "FAILED" && row.status !== "PARTIALLY_APPLIED") {
        throw new EnforcementConflictError(
          "Only failed or partial operations can be retried",
        );
      }
      if (retryAt <= now) {
        throw new EnforcementConflictError("Retry time must be in the future");
      }
      const updated = await tx.syntheticEnforcementOperation.update({
        where: { id: row.id },
        data: { retryAt, revision: { increment: 1 } },
      });
      await this.audit(
        tx,
        row.id,
        key,
        "RETRY_SCHEDULED",
        actorReference,
        null,
        "ALLOWED",
      );
      return mapOperation(
        await tx.syntheticEnforcementOperation.findUniqueOrThrow({
          where: { id: updated.id },
          include: includeOperation,
        }),
      );
    });
  }

  async supersede(
    key: SyntheticOperationKey,
    successorKey: SyntheticOperationKey,
    actorReference: string,
  ): Promise<EnforcementOperationRecord> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockKeys(tx, [key, successorKey]);
      const locked = new Map<
        SyntheticOperationKey,
        Awaited<ReturnType<typeof this.findAndLock>>
      >();
      for (const lockKey of [key, successorKey].sort()) {
        locked.set(lockKey, await this.findAndLock(tx, lockKey));
      }
      const row = locked.get(key)!;
      const successor = locked.get(successorKey)!;
      if (row.status !== "PENDING" || row.attemptCount !== 0) {
        throw new EnforcementConflictError(
          "Only an unattempted pending operation can be superseded",
        );
      }
      if (
        row.domain !== successor.domain ||
        row.action !== successor.action ||
        row.scope !== successor.scope ||
        row.targetReference !== successor.targetReference ||
        successor.status !== "PENDING" ||
        successor.id === row.id
      ) {
        throw new EnforcementConflictError(
          "Successor operation is incompatible",
        );
      }
      assertEnforcementTransition(row.status, "SUPERSEDED");
      const updated = await tx.syntheticEnforcementOperation.update({
        where: { id: row.id },
        data: {
          status: "SUPERSEDED",
          supersededByKey: successorKey,
          revision: { increment: 1 },
        },
      });
      await this.audit(
        tx,
        row.id,
        key,
        "OPERATION_SUPERSEDED",
        actorReference,
        null,
        "ALLOWED",
      );
      return mapOperation(
        await tx.syntheticEnforcementOperation.findUniqueOrThrow({
          where: { id: updated.id },
          include: includeOperation,
        }),
      );
    });
  }

  async noteReconciliation(
    key: SyntheticOperationKey,
    actorReference: string,
  ): Promise<EnforcementOperationRecord> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.findAndLock(tx, key);
      if (
        !["IN_PROGRESS", "PARTIALLY_APPLIED", "FAILED"].includes(row.status)
      ) {
        throw new EnforcementConflictError(
          "Operation is not eligible for reconciliation",
        );
      }
      await this.audit(
        tx,
        row.id,
        key,
        "RECONCILIATION_REQUESTED",
        actorReference,
        null,
        "ALLOWED",
      );
      return mapOperation(
        await tx.syntheticEnforcementOperation.findUniqueOrThrow({
          where: { id: row.id },
          include: includeOperation,
        }),
      );
    });
  }

  async getForAdapter(
    key: SyntheticOperationKey,
  ): Promise<EnforcementOperationRecord | null> {
    const row = await this.prisma.syntheticEnforcementOperation.findUnique({
      where: { idempotencyKey: key },
      include: includeOperation,
    });
    return row ? mapOperation(row) : null;
  }

  async metrics(now: Date): Promise<EnforcementMetricsSnapshot> {
    const [
      pending,
      retryCount,
      failureCount,
      acknowledgementCount,
      reconciliationCount,
    ] = await Promise.all([
      this.prisma.syntheticEnforcementOperation.findMany({
        where: { status: "PENDING" },
        select: { createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.syntheticEnforcementAudit.count({
        where: { action: "RETRY_SCHEDULED" },
      }),
      this.prisma.syntheticEnforcementReceipt.count({
        where: { outcome: "FAILED" },
      }),
      this.prisma.syntheticEnforcementReceipt.count(),
      this.prisma.syntheticEnforcementAudit.count({
        where: { action: "RECONCILIATION_REQUESTED" },
      }),
    ]);
    return {
      pendingCount: pending.length,
      oldestPendingAgeMs: pending[0]
        ? Math.max(0, now.getTime() - pending[0].createdAt.getTime())
        : 0,
      retryCount,
      failureCount,
      acknowledgementCount,
      reconciliationCount,
      observedAt: now,
    };
  }

  async recordAuthorizationDenial(
    key: SyntheticOperationKey,
    action: EnforcementAction,
  ): Promise<void> {
    await this.prisma.syntheticEnforcementAudit.create({
      data: {
        operationId: null,
        idempotencyKey: key,
        action: "AUTHORIZATION_DENIED",
        attemptedAction: action,
        actorReference: null,
        outcome: "DENIED",
        syntheticOnly: true,
      },
    });
  }

  private async findAndLock(
    tx: Prisma.TransactionClient,
    key: SyntheticOperationKey,
  ) {
    const row = await tx.syntheticEnforcementOperation.findUnique({
      where: { idempotencyKey: key },
    });
    if (!row) throw new EnforcementNotFoundError();
    await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM synthetic_enforcement_operation
      WHERE id = ${row.id}::uuid FOR UPDATE
    `;
    return tx.syntheticEnforcementOperation.findUniqueOrThrow({
      where: { id: row.id },
    });
  }

  private async lockKeys(
    tx: Prisma.TransactionClient,
    keys: readonly SyntheticOperationKey[],
  ): Promise<void> {
    for (const key of [...new Set(keys)].sort()) {
      await tx.$queryRaw<Array<{ locked: number }>>`
        SELECT 1::int AS locked
        FROM (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) AS lock_result
      `;
    }
  }

  private async audit(
    tx: Prisma.TransactionClient,
    operationId: string | null,
    key: SyntheticOperationKey,
    action: EnforcementAuditAction,
    actorReference: string | null,
    receiptKey: string | null,
    outcome: "ALLOWED" | "DENIED",
    attemptedAction: EnforcementAction | null = null,
  ): Promise<void> {
    await tx.syntheticEnforcementAudit.create({
      data: {
        operationId,
        idempotencyKey: key,
        action,
        attemptedAction,
        actorReference,
        receiptKey,
        outcome,
        syntheticOnly: true,
      },
    });
  }

  private statusForReceipt(
    outcome: SyntheticEnforcementReceiptInput["outcome"],
  ): SyntheticEnforcementStatus {
    return outcome;
  }
}
