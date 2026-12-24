import type {
  PolicyDocument,
  PolicyKey,
  PolicyLayer,
  PolicyLifecycleStatus,
  PolicyScope,
  PolicyVersionInput,
} from "../domain/policy.js";

export type PolicyAuditAction =
  "POLICY_CREATED" | "VERSION_CREATED" | "STATUS_CHANGED";

export interface PolicyAuditRecord {
  readonly id: string;
  readonly policyId: string;
  readonly policyVersionId: string | null;
  readonly action: PolicyAuditAction;
  readonly actorRef: string;
  readonly fromStatus: PolicyLifecycleStatus | null;
  readonly toStatus: PolicyLifecycleStatus | null;
  readonly reason: string | null;
  readonly correlationId: string | null;
  readonly createdAt: Date;
}

export interface PolicyVersionStateRecord {
  readonly status: PolicyLifecycleStatus;
  readonly revision: number;
  readonly updatedAt: Date;
}

export interface PolicyVersionRecord {
  readonly id: string;
  readonly policyId: string;
  readonly version: number;
  readonly layer: PolicyLayer;
  readonly priority: number;
  readonly scope: PolicyScope;
  readonly document: PolicyDocument;
  readonly createdAt: Date;
  readonly state: PolicyVersionStateRecord;
}

export interface PolicyRecord {
  readonly id: string;
  readonly key: PolicyKey;
  readonly createdAt: Date;
  readonly versions: readonly PolicyVersionRecord[];
  readonly auditEvents: readonly PolicyAuditRecord[];
}

export interface PolicyWriteMetadata {
  readonly actorRef: string;
  readonly reason?: string;
  readonly correlationId?: string;
}

export interface PolicyUnitOfWork {
  lockAndRead(key: PolicyKey): Promise<PolicyRecord>;
  createPolicy(
    key: PolicyKey,
    initialVersion: PolicyVersionInput,
    metadata: PolicyWriteMetadata,
  ): Promise<PolicyRecord>;
  createVersion(
    key: PolicyKey,
    version: PolicyVersionInput,
    metadata: PolicyWriteMetadata,
  ): Promise<PolicyRecord>;
  transitionVersionStatus(
    key: PolicyKey,
    version: number,
    nextStatus: PolicyLifecycleStatus,
    metadata: PolicyWriteMetadata,
  ): Promise<PolicyRecord>;
}

export interface PolicyRepository {
  transaction<T>(work: (unit: PolicyUnitOfWork) => Promise<T>): Promise<T>;
  findByKey(key: PolicyKey): Promise<PolicyRecord | null>;
}
