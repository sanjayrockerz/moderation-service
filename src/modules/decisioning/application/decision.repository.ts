import type {
  AssessmentProviderResult,
  SyntheticDecisionResult,
} from "../domain/contracts.js";
import type { SyntheticContextResult } from "../../context/application/synthetic-context-access.js";
import type { SyntheticFindingRecord } from "../domain/finding-records.js";

export const SYNTHETIC_DECISION_REPOSITORY = Symbol(
  "SYNTHETIC_DECISION_REPOSITORY",
);

export interface SyntheticDecisionRecord {
  readonly recordType: "DECISION";
  readonly caseKey?: string;
  readonly caseRevision?: number;
  readonly decisionId: string;
  readonly requestRef: string;
  readonly idempotencyKey: string;
  readonly callerRef: string;
  readonly subjectRef: string;
  readonly subjectRevision: string;
  readonly sourceRef: string;
  readonly sourceRevision: string;
  readonly assessmentId: string;
  readonly policyId: string;
  readonly policyVersion: number;
  readonly policyBindings: readonly {
    readonly policyId: string;
    readonly policyKey: string;
    readonly version: number;
  }[];
  readonly policySnapshotFingerprint: string;
  readonly contextStatus: SyntheticDecisionResult["provenance"]["contextStatus"];
  readonly evidenceIntegrity: SyntheticDecisionResult["evidenceIntegrity"];
  readonly outcome: SyntheticDecisionResult["outcome"];
  readonly supersedesDecisionId: string | null;
  readonly syntheticOnly: true;
}

export interface SyntheticAssessmentRecord {
  readonly recordType: "ASSESSMENT";
  readonly assessmentId: string;
  readonly decisionId: string;
  readonly status: AssessmentProviderResult["status"];
  readonly findingCount: number;
  readonly findingOutcomes: readonly string[];
  readonly providerRef: string;
  readonly providerVersion: string;
  readonly ruleVersion: string;
  readonly completeness: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
  readonly uncertainty: "NONE" | "PRESENT" | "UNSUPPORTED";
  readonly sourceRef: string;
  readonly sourceRevision: string;
  readonly syntheticOnly: true;
  readonly findings: readonly SyntheticFindingRecord[];
}

export interface SyntheticDecisionAuditEvent {
  readonly sequence: number;
  readonly eventType:
    | "CONTEXT_ACCESS_RECORDED"
    | "DECISION_RECORDED"
    | "DECISION_REPLAYED"
    | "IDEMPOTENCY_CONFLICT"
    | "DECISION_SUPERSEDED";
  readonly callerRef: string;
  readonly requestRef: string;
  readonly decisionId: string | null;
  readonly contextStatus: SyntheticContextResult["status"];
  readonly fieldsRequested: readonly string[];
  readonly outcome: string;
  readonly occurredAt: string;
  readonly syntheticOnly: true;
}

export interface SyntheticDecisionBundle {
  readonly decision: SyntheticDecisionRecord;
  readonly assessment: SyntheticAssessmentRecord;
  readonly evaluation: SyntheticDecisionResult;
  readonly auditEvents: readonly SyntheticDecisionAuditEvent[];
  readonly replayed: boolean;
}

export interface RecordSyntheticDecisionInput {
  readonly caseKey?: string;
  readonly caseRevision?: number;
  readonly callerRef: string;
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
  readonly decision: SyntheticDecisionResult;
  readonly context: SyntheticContextResult;
  readonly supersedesDecisionId?: string;
}

export interface SyntheticDecisionHistory {
  readonly subjectRef: string;
  readonly decisions: readonly SyntheticDecisionRecord[];
  readonly auditEvents: readonly SyntheticDecisionAuditEvent[];
  readonly syntheticOnly: true;
}

/** Exact, caller-scoped lookup for recovering a linked synthetic workflow. */
export interface LinkedDecisionLookup {
  readonly callerRef: string;
  readonly caseKey: string;
  readonly requestRef: string;
  readonly idempotencyKey: string;
  readonly subjectRef: string;
  readonly subjectRevision: string;
  readonly sourceRef: string;
  readonly sourceRevision: string;
}

export interface LinkedDecisionStatus {
  readonly decisionId: string;
  readonly outcome: SyntheticDecisionResult["outcome"];
}

export interface SyntheticDecisionRepository {
  findLinked(input: LinkedDecisionLookup): Promise<LinkedDecisionStatus | null>;
  resolveExisting(input: {
    callerRef: string;
    idempotencyKey: string;
    subjectRef: string;
    sourceRef: string;
    requestFingerprint: string;
    requestRef: string;
  }): Promise<SyntheticDecisionBundle | null>;
  record(input: RecordSyntheticDecisionInput): Promise<SyntheticDecisionBundle>;
  history(input: {
    callerRef: string;
    subjectRef: string;
  }): Promise<SyntheticDecisionHistory>;
}

export class DecisionIdempotencyConflictError extends Error {
  constructor() {
    super("Decision idempotency key was already used for different input");
    this.name = "DecisionIdempotencyConflictError";
  }
}

export class DecisionRevisionConflictError extends Error {
  constructor() {
    super(
      "Decision revision must link to a prior decision for the same subject and source or match the current open case",
    );
    this.name = "DecisionRevisionConflictError";
  }
}

export class DecisionIdentityConflictError extends Error {
  constructor() {
    super("Decision identity is already bound to another request key");
    this.name = "DecisionIdentityConflictError";
  }
}

export class DecisionRepositoryUnavailableError extends Error {
  constructor() {
    super("Decision repository is not configured");
    this.name = "DecisionRepositoryUnavailableError";
  }
}

export class UnconfiguredSyntheticDecisionRepository implements SyntheticDecisionRepository {
  async findLinked(): Promise<null> {
    throw new DecisionRepositoryUnavailableError();
  }
  async resolveExisting(): Promise<null> {
    throw new DecisionRepositoryUnavailableError();
  }

  async record(): Promise<SyntheticDecisionBundle> {
    throw new DecisionRepositoryUnavailableError();
  }

  async history(): Promise<SyntheticDecisionHistory> {
    throw new DecisionRepositoryUnavailableError();
  }
}
