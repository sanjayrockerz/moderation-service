import type {
  SyntheticEnforcementOperationCreate,
  SyntheticEnforcementReceiptInput,
  SyntheticEnforcementReceiptOutcome,
  SyntheticEnforcementStatus,
  SyntheticOperationKey,
} from "../domain/operation.js";

export type EnforcementAction =
  | "ISSUE_OPERATION"
  | "READ_OPERATION"
  | "EXECUTE_OPERATION"
  | "RECEIVE_ADAPTER_RECEIPT"
  | "SCHEDULE_RETRY"
  | "RECONCILE_OPERATION"
  | "SUPERSEDE_OPERATION"
  | "READ_METRICS";

export type EnforcementAuditAction =
  | "OPERATION_CREATED"
  | "OPERATION_CREATE_REPLAY"
  | "OPERATION_READ"
  | "ATTEMPT_STARTED"
  | "RECEIPT_RECORDED"
  | "RECEIPT_IGNORED"
  | "RETRY_SCHEDULED"
  | "RECONCILIATION_REQUESTED"
  | "OPERATION_SUPERSEDED"
  | "AUTHORIZATION_DENIED";

export interface EnforcementReceiptRecord extends SyntheticEnforcementReceiptInput {
  readonly id: string;
  readonly operationId: string;
  readonly stateApplied: boolean;
  readonly recordedAt: Date;
  readonly syntheticOnly: true;
}

export interface EnforcementAuditRecord {
  readonly id: string;
  readonly operationId: string | null;
  readonly idempotencyKey: SyntheticOperationKey;
  readonly action: EnforcementAuditAction;
  readonly attemptedAction: EnforcementAction | null;
  readonly actorReference: string | null;
  readonly receiptKey: string | null;
  readonly outcome: "ALLOWED" | "DENIED";
  readonly occurredAt: Date;
  readonly syntheticOnly: true;
}

export interface EnforcementOperationRecord extends SyntheticEnforcementOperationCreate {
  readonly id: string;
  readonly status: SyntheticEnforcementStatus;
  readonly attemptCount: number;
  readonly retryAt: Date | null;
  readonly supersededByKey: SyntheticOperationKey | null;
  readonly revision: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly syntheticOnly: true;
  readonly receipts: readonly EnforcementReceiptRecord[];
  readonly auditEvents: readonly EnforcementAuditRecord[];
}

export interface EnforcementMetricsSnapshot {
  readonly pendingCount: number;
  readonly oldestPendingAgeMs: number;
  readonly retryCount: number;
  readonly failureCount: number;
  readonly acknowledgementCount: number;
  readonly reconciliationCount: number;
  readonly observedAt: Date;
}

export interface EnforcementRepository {
  create(
    input: SyntheticEnforcementOperationCreate,
    actorReference: string,
  ): Promise<EnforcementOperationRecord>;
  get(
    key: SyntheticOperationKey,
    actorReference: string,
  ): Promise<EnforcementOperationRecord | null>;
  beginAttempt(
    key: SyntheticOperationKey,
    actorReference: string,
    now: Date,
  ): Promise<EnforcementOperationRecord>;
  recordReceipt(
    receipt: SyntheticEnforcementReceiptInput,
    actorReference: string,
  ): Promise<EnforcementOperationRecord>;
  scheduleRetry(
    key: SyntheticOperationKey,
    retryAt: Date,
    actorReference: string,
    now: Date,
  ): Promise<EnforcementOperationRecord>;
  supersede(
    key: SyntheticOperationKey,
    successorKey: SyntheticOperationKey,
    actorReference: string,
  ): Promise<EnforcementOperationRecord>;
  noteReconciliation(
    key: SyntheticOperationKey,
    actorReference: string,
  ): Promise<EnforcementOperationRecord>;
  getForAdapter(
    key: SyntheticOperationKey,
  ): Promise<EnforcementOperationRecord | null>;
  metrics(now: Date): Promise<EnforcementMetricsSnapshot>;
  recordAuthorizationDenial(
    key: SyntheticOperationKey,
    action: EnforcementAction,
  ): Promise<void>;
}

export interface EnforcementOperationOutcome {
  readonly operationKey: SyntheticOperationKey;
  readonly status: SyntheticEnforcementStatus;
  readonly receiptOutcome?: SyntheticEnforcementReceiptOutcome;
}
