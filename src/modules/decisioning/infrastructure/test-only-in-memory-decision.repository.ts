import type {
  LinkedDecisionLookup,
  LinkedDecisionStatus,
  RecordSyntheticDecisionInput,
  SyntheticAssessmentRecord,
  SyntheticDecisionAuditEvent,
  SyntheticDecisionBundle,
  SyntheticDecisionHistory,
  SyntheticDecisionRecord,
  SyntheticDecisionRepository,
} from "../application/decision.repository.js";
import {
  DecisionIdempotencyConflictError,
  DecisionIdentityConflictError,
  DecisionRevisionConflictError,
} from "../application/decision.repository.js";
import { boundSyntheticFindings } from "../domain/finding-records.js";

interface StoredEntry {
  readonly fingerprint: string;
  readonly decision: SyntheticDecisionRecord;
  readonly assessment: SyntheticAssessmentRecord;
  readonly evaluation: RecordSyntheticDecisionInput["decision"];
  readonly callerRef: string;
  auditEvents: readonly SyntheticDecisionAuditEvent[];
}

function freezeDeep<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const nested of Object.values(value)) freezeDeep(nested);
    Object.freeze(value);
  }
  return value;
}

/** Explicitly process-local test adapter. Never registered by AppModule. */
export class TestOnlyInMemorySyntheticDecisionRepository implements SyntheticDecisionRepository {
  private readonly entries = new Map<string, StoredEntry>();
  private readonly byDecisionId = new Map<string, StoredEntry>();

  async findLinked(
    input: LinkedDecisionLookup,
  ): Promise<LinkedDecisionStatus | null> {
    const entry = this.entries.get(this.idempotencyIdentity(input));
    const decision = entry?.decision;
    if (
      !decision ||
      decision.caseKey !== input.caseKey ||
      decision.requestRef !== input.requestRef ||
      decision.subjectRevision !== input.subjectRevision ||
      decision.sourceRevision !== input.sourceRevision
    )
      return null;
    return { decisionId: decision.decisionId, outcome: decision.outcome };
  }

  async resolveExisting(input: {
    callerRef: string;
    idempotencyKey: string;
    subjectRef: string;
    sourceRef: string;
    requestFingerprint: string;
    requestRef: string;
  }): Promise<SyntheticDecisionBundle | null> {
    const identity = this.idempotencyIdentity(input);
    const existing = this.entries.get(identity);
    if (!existing) return null;
    if (existing.fingerprint !== input.requestFingerprint) {
      existing.auditEvents = Object.freeze([
        ...existing.auditEvents,
        this.eventForStored(
          existing,
          existing.auditEvents.length + 1,
          "IDEMPOTENCY_CONFLICT",
          input.requestRef,
          null,
          "CONFLICT",
        ),
      ]);
      throw new DecisionIdempotencyConflictError();
    }
    existing.auditEvents = Object.freeze([
      ...existing.auditEvents,
      this.eventForStored(
        existing,
        existing.auditEvents.length + 1,
        "DECISION_REPLAYED",
        input.requestRef,
        existing.decision.decisionId,
        "REPLAYED",
      ),
    ]);
    return this.bundle(existing, true);
  }

  async record(
    input: RecordSyntheticDecisionInput,
  ): Promise<SyntheticDecisionBundle> {
    const identity = this.idempotencyIdentity(input);
    const existing = this.entries.get(identity);
    if (existing) {
      if (existing.fingerprint !== input.requestFingerprint) {
        existing.auditEvents = Object.freeze([
          ...existing.auditEvents,
          this.event(
            existing.auditEvents.length + 1,
            "IDEMPOTENCY_CONFLICT",
            input,
            null,
            "CONFLICT",
          ),
        ]);
        throw new DecisionIdempotencyConflictError();
      }
      existing.auditEvents = Object.freeze([
        ...existing.auditEvents,
        this.event(
          existing.auditEvents.length + 1,
          "DECISION_REPLAYED",
          input,
          existing.decision.decisionId,
          "REPLAYED",
        ),
      ]);
      return this.bundle(existing, true);
    }

    let supersedesDecisionId: string | null = null;
    if (input.supersedesDecisionId === input.decision.decisionId) {
      throw new DecisionRevisionConflictError();
    }
    if (input.supersedesDecisionId) {
      const prior = this.byDecisionId.get(input.supersedesDecisionId);
      if (
        !prior ||
        prior.callerRef !== input.callerRef ||
        prior.decision.subjectRef !== input.decision.subject.localId ||
        prior.decision.sourceRef !== input.decision.source.localId ||
        prior.decision.subjectRevision !== input.decision.subject.revision ||
        prior.decision.sourceRevision !== input.decision.source.revision ||
        [...this.byDecisionId.values()].some(
          (entry) =>
            entry.decision.supersedesDecisionId === input.supersedesDecisionId,
        )
      ) {
        throw new DecisionRevisionConflictError();
      }
      supersedesDecisionId = input.supersedesDecisionId;
    }

    const assessment = this.assessmentRecord(input);
    const decision = this.decisionRecord(input, supersedesDecisionId);
    const sameIdentity = this.byDecisionId.get(decision.decisionId);
    if (sameIdentity) {
      throw new DecisionIdentityConflictError();
    }
    const initialAudit: SyntheticDecisionAuditEvent[] = [
      this.event(
        1,
        "CONTEXT_ACCESS_RECORDED",
        input,
        null,
        input.context.status,
      ),
      this.event(
        2,
        "DECISION_RECORDED",
        input,
        decision.decisionId,
        decision.outcome,
      ),
    ];
    const entry: StoredEntry = {
      fingerprint: input.requestFingerprint,
      decision: Object.freeze(decision),
      assessment: Object.freeze(assessment),
      evaluation: freezeDeep(structuredClone(input.decision)),
      callerRef: input.callerRef,
      auditEvents: Object.freeze(initialAudit),
    };
    this.entries.set(identity, entry);
    this.byDecisionId.set(decision.decisionId, entry);

    if (supersedesDecisionId) {
      const prior = this.byDecisionId.get(supersedesDecisionId)!;
      prior.auditEvents = Object.freeze([
        ...prior.auditEvents,
        this.event(
          prior.auditEvents.length + 1,
          "DECISION_SUPERSEDED",
          input,
          decision.decisionId,
          "SUPERSEDED_BY_NEW_DECISION",
        ),
      ]);
    }
    return this.bundle(entry, false);
  }

  async history(input: {
    callerRef: string;
    subjectRef: string;
  }): Promise<SyntheticDecisionHistory> {
    const records = [...this.entries.values()]
      .filter(
        (entry) =>
          entry.callerRef === input.callerRef &&
          entry.decision.subjectRef === input.subjectRef,
      )
      .sort((left, right) =>
        left.decision.decisionId.localeCompare(right.decision.decisionId),
      );
    const orderedAudit = records
      .flatMap((entry) => entry.auditEvents)
      .sort(
        (left, right) =>
          left.occurredAt.localeCompare(right.occurredAt) ||
          left.requestRef.localeCompare(right.requestRef) ||
          left.eventType.localeCompare(right.eventType),
      )
      .map((event, index) => Object.freeze({ ...event, sequence: index + 1 }));
    return Object.freeze({
      subjectRef: input.subjectRef,
      decisions: Object.freeze(records.map((entry) => entry.decision)),
      auditEvents: Object.freeze(orderedAudit),
      syntheticOnly: true,
    });
  }

  private idempotencyIdentity(input: {
    callerRef: string;
    idempotencyKey: string;
    subjectRef?: string;
    sourceRef?: string;
    decision?: RecordSyntheticDecisionInput["decision"];
  }): string {
    return [
      input.callerRef,
      input.subjectRef ?? input.decision?.subject.localId,
      input.sourceRef ?? input.decision?.source.localId,
      input.idempotencyKey,
    ].join("\u0000");
  }

  private decisionRecord(
    input: RecordSyntheticDecisionInput,
    supersedesDecisionId: string | null,
  ): SyntheticDecisionRecord {
    return {
      recordType: "DECISION",
      ...(input.caseKey ? { caseKey: input.caseKey } : {}),
      ...(input.caseRevision !== undefined
        ? { caseRevision: input.caseRevision }
        : {}),
      decisionId: input.decision.decisionId,
      requestRef: input.decision.requestRef,
      idempotencyKey: input.idempotencyKey,
      callerRef: input.callerRef,
      subjectRef: input.decision.subject.localId,
      subjectRevision: input.decision.provenance.subjectRevision,
      sourceRef: input.decision.source.localId,
      sourceRevision: input.decision.provenance.sourceRevision,
      assessmentId: input.decision.assessmentId,
      policyId: input.decision.policyBinding.policyId,
      policyVersion: input.decision.policyBinding.version,
      policyBindings: Object.freeze(
        input.decision.policyBindings.map((binding) =>
          Object.freeze({ ...binding }),
        ),
      ),
      policySnapshotFingerprint:
        input.decision.provenance.policySnapshotFingerprint,
      contextStatus: input.context.status,
      evidenceIntegrity: input.decision.evidenceIntegrity,
      outcome: input.decision.outcome,
      supersedesDecisionId,
      syntheticOnly: true,
    };
  }

  private assessmentRecord(
    input: RecordSyntheticDecisionInput,
  ): SyntheticAssessmentRecord {
    const available =
      input.decision.assessment?.status === "AVAILABLE"
        ? input.decision.assessment.assessment
        : null;
    return Object.freeze({
      recordType: "ASSESSMENT",
      assessmentId: input.decision.assessmentId,
      decisionId: input.decision.decisionId,
      status: input.decision.assessment?.status ?? "UNAVAILABLE",
      findingCount: available?.findings.length ?? 0,
      findingOutcomes: Object.freeze(
        available?.findings.map((finding) => finding.outcome) ?? [],
      ),
      findings: Object.freeze(boundSyntheticFindings(input.decision)),
      providerRef:
        input.decision.assessment?.providerRef ??
        "synthetic:provider:not-invoked",
      providerVersion: input.decision.assessment?.providerVersion ?? "0.0.0",
      ruleVersion:
        input.decision.assessment?.ruleVersion ??
        "synthetic:rules:not-invoked:v1",
      completeness: input.decision.assessment?.completeness ?? "UNAVAILABLE",
      uncertainty: input.decision.assessment?.uncertainty ?? "PRESENT",
      sourceRef: input.decision.source.localId,
      sourceRevision: input.decision.provenance.sourceRevision,
      syntheticOnly: true,
    });
  }

  private event(
    sequence: number,
    eventType: SyntheticDecisionAuditEvent["eventType"],
    input: RecordSyntheticDecisionInput,
    decisionId: string | null,
    outcome: string,
  ): SyntheticDecisionAuditEvent {
    return Object.freeze({
      sequence,
      eventType,
      callerRef: input.callerRef,
      requestRef: input.decision.requestRef,
      decisionId,
      contextStatus: input.context.status,
      fieldsRequested: Object.freeze([...input.context.audit.requestedFields]),
      outcome,
      occurredAt: new Date().toISOString(),
      syntheticOnly: true,
    });
  }

  private eventForStored(
    entry: StoredEntry,
    sequence: number,
    eventType: SyntheticDecisionAuditEvent["eventType"],
    requestRef: string,
    decisionId: string | null,
    outcome: string,
  ): SyntheticDecisionAuditEvent {
    return Object.freeze({
      sequence,
      eventType,
      callerRef: entry.callerRef,
      requestRef,
      decisionId,
      contextStatus: entry.decision.contextStatus,
      fieldsRequested: Object.freeze([
        ...(entry.auditEvents[0]?.fieldsRequested ?? []),
      ]),
      outcome,
      occurredAt: new Date().toISOString(),
      syntheticOnly: true,
    });
  }

  private bundle(
    entry: StoredEntry,
    replayed: boolean,
  ): SyntheticDecisionBundle {
    return Object.freeze({
      decision: entry.decision,
      assessment: entry.assessment,
      evaluation: entry.evaluation,
      auditEvents: Object.freeze([...entry.auditEvents]),
      replayed,
    });
  }
}
