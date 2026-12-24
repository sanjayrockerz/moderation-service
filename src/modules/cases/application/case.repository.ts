import type {
  SyntheticCaseCreate,
  SyntheticCaseKey,
  SyntheticCaseStatus,
  SyntheticCasePurpose,
  SyntheticCaseRelationType,
  SyntheticEvidenceReference,
  SyntheticSourceReference,
  SyntheticCaseSubject,
} from "../domain/case.js";

export type CaseAction =
  | "READ_CASE"
  | "CREATE_CASE"
  | "ASSOCIATE_SUBJECT"
  | "ASSOCIATE_SOURCE"
  | "ASSIGN_CASE"
  | "CLOSE_CASE"
  | "REOPEN_CASE"
  | "RELATE_CASE"
  | "ADD_EVIDENCE_REFERENCE"
  | "READ_EVIDENCE_REFERENCE";

export type CaseAuditAction =
  | "CASE_CREATED"
  | "CASE_CREATE_REPLAY"
  | "CASE_READ"
  | "SUBJECT_ASSOCIATED"
  | "SOURCE_REFERENCE_ASSOCIATED"
  | "CASE_ASSIGNED"
  | "CASE_CLOSED"
  | "CASE_REOPENED"
  | "CASE_DUPLICATE_LINKED"
  | "CASE_RELATED_LINKED"
  | "EVIDENCE_REFERENCE_ADDED"
  | "EVIDENCE_REFERENCES_READ"
  | "AUTHORIZATION_DENIED";

export interface CaseAuditRecord {
  readonly id: string;
  readonly caseId: string | null;
  readonly caseKey: SyntheticCaseKey;
  readonly action: CaseAuditAction;
  readonly attemptedAction: CaseAction | null;
  readonly referenceKey: string | null;
  readonly referenceType: string | null;
  readonly referenceRevision: string | null;
  readonly actorRef: string | null;
  readonly outcome: "ALLOWED" | "DENIED";
  readonly occurredAt: Date;
  readonly syntheticOnly: true;
}

export interface SyntheticCaseRecord {
  readonly id: string;
  readonly caseKey: SyntheticCaseKey;
  readonly status: SyntheticCaseStatus;
  readonly purpose: SyntheticCasePurpose;
  readonly assignedToRef: string | null;
  readonly revision: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly syntheticOnly: true;
  readonly subjects: readonly SyntheticCaseSubject[];
  readonly sourceReferences: readonly SyntheticSourceReference[];
  readonly evidenceReferences: readonly SyntheticEvidenceReference[];
  readonly auditEvents: readonly CaseAuditRecord[];
  readonly relations: readonly {
    readonly caseKey: SyntheticCaseKey;
    readonly relation: SyntheticCaseRelationType;
  }[];
}

export interface CaseWriteActor {
  readonly actorRef: string;
}

export interface CaseUnitOfWork {
  create(
    input: SyntheticCaseCreate,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord>;
  get(
    caseKey: SyntheticCaseKey,
    actor: CaseWriteActor,
    includeEvidence?: boolean,
  ): Promise<SyntheticCaseRecord | null>;
  associateSubject(
    caseKey: SyntheticCaseKey,
    subject: SyntheticCaseSubject,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord>;
  associateSource(
    caseKey: SyntheticCaseKey,
    source: SyntheticSourceReference,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord>;
  assign(
    caseKey: SyntheticCaseKey,
    assigneeRef: string,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord>;
  close(
    caseKey: SyntheticCaseKey,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord>;
  reopen(
    caseKey: SyntheticCaseKey,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord>;
  relate(
    caseKey: SyntheticCaseKey,
    relatedCaseKey: SyntheticCaseKey,
    relation: SyntheticCaseRelationType,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord>;
  addEvidenceReference(
    caseKey: SyntheticCaseKey,
    reference: SyntheticEvidenceReference,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord>;
}

export interface CaseRepository {
  transaction<T>(work: (unit: CaseUnitOfWork) => Promise<T>): Promise<T>;
  get(caseKey: SyntheticCaseKey): Promise<SyntheticCaseRecord | null>;
  recordAuthorizationDenial(
    caseKey: SyntheticCaseKey,
    attemptedAction: CaseAction,
  ): Promise<void>;
}
