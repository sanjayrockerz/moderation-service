import type { Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import { CaseConflictError, CaseNotFoundError } from "../domain/case.js";
import type {
  SyntheticCaseCreate,
  SyntheticCaseKey,
  SyntheticCaseSubject,
  SyntheticEvidenceReference,
  SyntheticSourceReference,
} from "../domain/case.js";
import type {
  CaseAction,
  CaseAuditAction,
  CaseAuditRecord,
  CaseRepository,
  CaseUnitOfWork,
  CaseWriteActor,
  SyntheticCaseRecord,
} from "../application/case.repository.js";

const includeCase = {
  subjects: { orderBy: { createdAt: "asc" } },
  sourceReferences: { orderBy: { createdAt: "asc" } },
  evidenceReferences: { orderBy: { createdAt: "asc" } },
  auditEvents: { orderBy: [{ occurredAt: "asc" }, { id: "asc" }] },
  relationsFrom: {
    include: { relatedCase: { select: { caseKey: true } } },
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.SyntheticCaseInclude;

type DatabaseCase = Prisma.SyntheticCaseGetPayload<{
  include: typeof includeCase;
}>;

const missingRevision = "synthetic:unspecified";

function stableJson(value: readonly Record<string, unknown>[]): string {
  return JSON.stringify(
    [...value].sort((left, right) =>
      JSON.stringify(left).localeCompare(JSON.stringify(right)),
    ),
  );
}

function mapAudit(event: DatabaseCase["auditEvents"][number]): CaseAuditRecord {
  return {
    id: event.id,
    caseId: event.caseId,
    caseKey: event.caseKey as SyntheticCaseKey,
    action: event.action,
    attemptedAction: event.attemptedAction,
    referenceKey: event.referenceKey,
    referenceType: event.referenceType,
    referenceRevision: event.referenceRevision,
    actorRef: event.actorRef,
    outcome: event.outcome,
    occurredAt: event.occurredAt,
    syntheticOnly: true,
  };
}

function mapCase(record: DatabaseCase): SyntheticCaseRecord {
  return {
    id: record.id,
    caseKey: record.caseKey as SyntheticCaseKey,
    status: record.status,
    purpose: "TEST_ONLY",
    assignedToRef: record.assignedToRef,
    revision: record.revision,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    syntheticOnly: true,
    subjects: record.subjects.map((subject) => ({
      sourceSystem: "synthetic-test",
      kind: subject.kind,
      localId: subject.localId as SyntheticCaseSubject["localId"],
      ...(subject.revision !== missingRevision
        ? { revision: subject.revision as SyntheticCaseSubject["revision"] }
        : {}),
    })),
    sourceReferences: record.sourceReferences.map((source) => ({
      sourceSystem: "synthetic-test",
      recordType: source.recordType as SyntheticSourceReference["recordType"],
      localId: source.localId as SyntheticSourceReference["localId"],
      ...(source.revision !== missingRevision
        ? { revision: source.revision as SyntheticSourceReference["revision"] }
        : {}),
    })),
    evidenceReferences: record.evidenceReferences.map((reference) => ({
      evidenceKey:
        reference.evidenceKey as SyntheticEvidenceReference["evidenceKey"],
      referenceKind: "SOURCE_RECORD_REF",
      source: {
        sourceSystem: "synthetic-test",
        recordType:
          reference.recordType as SyntheticEvidenceReference["source"]["recordType"],
        localId:
          reference.localId as SyntheticEvidenceReference["source"]["localId"],
        ...(reference.sourceRevision !== missingRevision
          ? {
              revision:
                reference.sourceRevision as SyntheticEvidenceReference["source"]["revision"],
            }
          : {}),
      },
    })),
    auditEvents: record.auditEvents.map(mapAudit),
    relations: record.relationsFrom.map((relation) => ({
      caseKey: relation.relatedCase.caseKey as SyntheticCaseKey,
      relation: relation.relation,
    })),
  };
}

export class PrismaCaseRepository implements CaseRepository {
  constructor(private readonly prisma: PrismaService) {}

  transaction<T>(work: (unit: CaseUnitOfWork) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(new PrismaCaseUnitOfWork(tx)));
  }

  async get(caseKey: SyntheticCaseKey): Promise<SyntheticCaseRecord | null> {
    const record = await this.prisma.syntheticCase.findUnique({
      where: { caseKey },
      include: includeCase,
    });
    return record ? mapCase(record) : null;
  }

  async recordAuthorizationDenial(
    caseKey: SyntheticCaseKey,
    attemptedAction: CaseAction,
  ): Promise<void> {
    await this.prisma.syntheticCaseAuditEvent.create({
      data: {
        caseKey,
        action: "AUTHORIZATION_DENIED",
        attemptedAction,
        actorRef: null,
        outcome: "DENIED",
        syntheticOnly: true,
      },
    });
  }
}

class PrismaCaseUnitOfWork implements CaseUnitOfWork {
  constructor(private readonly tx: Prisma.TransactionClient) {}

  async create(
    input: SyntheticCaseCreate,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord> {
    await this.lockCaseKey(input.caseKey);
    const existing = await this.tx.syntheticCase.findUnique({
      where: { caseKey: input.caseKey },
      include: includeCase,
    });
    if (existing) {
      const existingSubjects = existing.subjects.map((item) => ({
        kind: item.kind,
        localId: item.localId,
        revision: item.revision,
      }));
      const requestedSubjects = input.subjects.map((item) => ({
        kind: item.kind,
        localId: item.localId,
        revision: item.revision ?? missingRevision,
      }));
      const existingSources = existing.sourceReferences.map((item) => ({
        recordType: item.recordType,
        localId: item.localId,
        revision: item.revision,
      }));
      const requestedSources = input.sourceReferences.map((item) => ({
        recordType: item.recordType,
        localId: item.localId,
        revision: item.revision ?? missingRevision,
      }));
      if (
        existing.purpose !== input.purpose ||
        stableJson(existingSubjects) !== stableJson(requestedSubjects) ||
        stableJson(existingSources) !== stableJson(requestedSources)
      ) {
        throw new CaseConflictError(
          "Synthetic case key already exists with different initial references",
        );
      }
      await this.audit(
        existing.id,
        input.caseKey,
        "CASE_CREATE_REPLAY",
        actor.actorRef,
        null,
      );
      return this.readById(existing.id);
    }

    const record = await this.tx.syntheticCase.create({
      data: {
        caseKey: input.caseKey,
        purpose: input.purpose,
        syntheticOnly: true,
        subjects: {
          create: input.subjects.map((subject) => ({
            kind: subject.kind,
            localId: subject.localId,
            revision: subject.revision ?? missingRevision,
          })),
        },
        sourceReferences: {
          create: input.sourceReferences.map((source) => ({
            recordType: source.recordType,
            localId: source.localId,
            revision: source.revision ?? missingRevision,
          })),
        },
      },
    });
    await this.audit(
      record.id,
      input.caseKey,
      "CASE_CREATED",
      actor.actorRef,
      null,
    );
    return this.readById(record.id);
  }

  async get(
    caseKey: SyntheticCaseKey,
    actor: CaseWriteActor,
    includeEvidence = false,
  ): Promise<SyntheticCaseRecord | null> {
    const record = await this.tx.syntheticCase.findUnique({
      where: { caseKey },
      select: { id: true },
    });
    await this.audit(
      record?.id ?? null,
      caseKey,
      "CASE_READ",
      actor.actorRef,
      null,
    );
    if (!record) return null;
    if (includeEvidence) {
      await this.audit(
        record.id,
        caseKey,
        "EVIDENCE_REFERENCES_READ",
        actor.actorRef,
        null,
      );
    }
    const row = await this.tx.syntheticCase.findUniqueOrThrow({
      where: { id: record.id },
      include: {
        ...includeCase,
        evidenceReferences: includeEvidence
          ? includeCase.evidenceReferences
          : { where: { id: "00000000-0000-0000-0000-000000000000" } },
        auditEvents: includeEvidence
          ? includeCase.auditEvents
          : {
              ...includeCase.auditEvents,
              where: {
                action: {
                  notIn: [
                    "EVIDENCE_REFERENCE_ADDED",
                    "EVIDENCE_REFERENCES_READ",
                  ],
                },
              },
            },
      },
    });
    return mapCase(row);
  }

  async associateSubject(
    caseKey: SyntheticCaseKey,
    subject: SyntheticCaseSubject,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord> {
    const record = await this.findAndLock(caseKey);
    this.ensureOpen(record.status);
    const revision = subject.revision ?? missingRevision;
    const existing = await this.tx.syntheticCaseSubject.findFirst({
      where: {
        caseId: record.id,
        kind: subject.kind,
        localId: subject.localId,
        revision,
      },
    });
    if (!existing) {
      await this.tx.syntheticCaseSubject.create({
        data: {
          caseId: record.id,
          kind: subject.kind,
          localId: subject.localId,
          revision,
        },
      });
      await this.touch(record.id);
    }
    await this.audit(
      record.id,
      caseKey,
      "SUBJECT_ASSOCIATED",
      actor.actorRef,
      null,
      subject.localId,
      subject.kind,
      subject.revision ?? missingRevision,
    );
    return this.readById(record.id);
  }

  async associateSource(
    caseKey: SyntheticCaseKey,
    source: SyntheticSourceReference,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord> {
    const record = await this.findAndLock(caseKey);
    this.ensureOpen(record.status);
    const revision = source.revision ?? missingRevision;
    const existing = await this.tx.syntheticCaseSourceRef.findFirst({
      where: {
        caseId: record.id,
        sourceSystem: source.sourceSystem,
        recordType: source.recordType,
        localId: source.localId,
        revision,
      },
    });
    if (!existing) {
      await this.tx.syntheticCaseSourceRef.create({
        data: {
          caseId: record.id,
          sourceSystem: source.sourceSystem,
          recordType: source.recordType,
          localId: source.localId,
          revision,
        },
      });
      await this.touch(record.id);
    }
    await this.audit(
      record.id,
      caseKey,
      "SOURCE_REFERENCE_ASSOCIATED",
      actor.actorRef,
      null,
      source.localId,
      source.recordType,
      revision,
    );
    return this.readById(record.id);
  }

  async assign(
    caseKey: SyntheticCaseKey,
    assigneeRef: string,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord> {
    const record = await this.findAndLock(caseKey);
    this.ensureOpen(record.status);
    if (record.assignedToRef !== assigneeRef) {
      await this.tx.syntheticCase.update({
        where: { id: record.id },
        data: { assignedToRef: assigneeRef, revision: { increment: 1 } },
      });
    }
    await this.audit(
      record.id,
      caseKey,
      "CASE_ASSIGNED",
      actor.actorRef,
      null,
      assigneeRef,
      "ASSIGNEE",
      null,
    );
    return this.readById(record.id);
  }

  async close(
    caseKey: SyntheticCaseKey,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord> {
    const record = await this.findAndLock(caseKey);
    if (record.status === "OPEN") {
      await this.tx.syntheticCase.update({
        where: { id: record.id },
        data: { status: "CLOSED", revision: { increment: 1 } },
      });
    }
    await this.audit(record.id, caseKey, "CASE_CLOSED", actor.actorRef, null);
    return this.readById(record.id);
  }

  async addEvidenceReference(
    caseKey: SyntheticCaseKey,
    reference: SyntheticEvidenceReference,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord> {
    const record = await this.findAndLock(caseKey);
    this.ensureOpen(record.status);
    const sourceRevision = reference.source.revision ?? missingRevision;
    const existing = await this.tx.syntheticCaseEvidenceRef.findUnique({
      where: {
        caseId_evidenceKey: {
          caseId: record.id,
          evidenceKey: reference.evidenceKey,
        },
      },
    });
    if (existing) {
      if (
        existing.recordType !== reference.source.recordType ||
        existing.localId !== reference.source.localId ||
        existing.sourceRevision !== sourceRevision
      ) {
        throw new CaseConflictError(
          "Synthetic evidence key already points to a different reference",
        );
      }
    } else {
      await this.tx.syntheticCaseEvidenceRef.create({
        data: {
          caseId: record.id,
          evidenceKey: reference.evidenceKey,
          referenceKind: reference.referenceKind,
          sourceSystem: reference.source.sourceSystem,
          recordType: reference.source.recordType,
          localId: reference.source.localId,
          sourceRevision,
        },
      });
      await this.touch(record.id);
    }
    await this.audit(
      record.id,
      caseKey,
      "EVIDENCE_REFERENCE_ADDED",
      actor.actorRef,
      null,
      reference.evidenceKey,
      reference.referenceKind,
      sourceRevision,
    );
    return this.readById(record.id);
  }

  async reopen(
    caseKey: SyntheticCaseKey,
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord> {
    const record = await this.findAndLock(caseKey);
    if (record.status !== "CLOSED") {
      throw new CaseConflictError(
        "Only a closed synthetic case can be reopened",
      );
    }
    await this.tx.syntheticCase.update({
      where: { id: record.id },
      data: { status: "OPEN", revision: { increment: 1 } },
    });
    await this.audit(record.id, caseKey, "CASE_REOPENED", actor.actorRef, null);
    return this.readById(record.id);
  }

  async relate(
    caseKey: SyntheticCaseKey,
    relatedCaseKey: SyntheticCaseKey,
    relation: "DUPLICATE_OF" | "RELATED_TO",
    actor: CaseWriteActor,
  ): Promise<SyntheticCaseRecord> {
    const lockOrder = [caseKey, relatedCaseKey].sort();
    const locked = new Map<
      string,
      Awaited<ReturnType<typeof this.findAndLock>>
    >();
    for (const key of lockOrder) locked.set(key, await this.findAndLock(key));
    const record = locked.get(caseKey)!;
    this.ensureOpen(record.status);
    const related = locked.get(relatedCaseKey)!;
    this.ensureOpen(related.status);
    const [fromReport, toReport] = await Promise.all([
      this.tx.syntheticCaseSourceRef.findFirst({
        where: { caseId: record.id, recordType: "synthetic:report-reference" },
        select: { id: true },
      }),
      this.tx.syntheticCaseSourceRef.findFirst({
        where: {
          caseId: related.id,
          recordType: "synthetic:report-reference",
        },
        select: { id: true },
      }),
    ]);
    if (!fromReport || !toReport) {
      throw new CaseConflictError(
        "Synthetic report relationships require a test report reference on both cases",
      );
    }
    const existing = await this.tx.syntheticCaseRelation.findUnique({
      where: {
        caseId_relatedCaseId_relation: {
          caseId: record.id,
          relatedCaseId: related.id,
          relation,
        },
      },
    });
    if (!existing) {
      await this.tx.syntheticCaseRelation.create({
        data: { caseId: record.id, relatedCaseId: related.id, relation },
      });
      await this.touch(record.id);
    }
    await this.audit(
      record.id,
      caseKey,
      relation === "DUPLICATE_OF"
        ? "CASE_DUPLICATE_LINKED"
        : "CASE_RELATED_LINKED",
      actor.actorRef,
      null,
      relatedCaseKey,
      relation,
      null,
    );
    return this.readById(record.id);
  }

  private async findAndLock(caseKey: SyntheticCaseKey) {
    const record = await this.tx.syntheticCase.findUnique({
      where: { caseKey },
    });
    if (!record) throw new CaseNotFoundError(caseKey);
    await this.tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM synthetic_case WHERE id = ${record.id}::uuid FOR UPDATE
    `;
    return this.tx.syntheticCase.findUniqueOrThrow({
      where: { id: record.id },
    });
  }

  private async lockCaseKey(caseKey: SyntheticCaseKey): Promise<void> {
    await this.tx.$queryRaw<Array<{ locked: number }>>`
      SELECT 1::int AS locked
      FROM (SELECT pg_advisory_xact_lock(hashtextextended(${caseKey}, 0))) AS lock_result
    `;
  }

  private ensureOpen(status: "OPEN" | "CLOSED"): void {
    if (status === "CLOSED") {
      throw new CaseConflictError("Closed synthetic cases cannot be modified");
    }
  }

  private async touch(caseId: string): Promise<void> {
    await this.tx.syntheticCase.update({
      where: { id: caseId },
      data: { revision: { increment: 1 } },
    });
  }

  private async audit(
    caseId: string | null,
    caseKey: SyntheticCaseKey,
    action: Exclude<CaseAuditAction, "AUTHORIZATION_DENIED">,
    actorRef: string,
    attemptedAction: CaseAction | null,
    referenceKey: string | null = null,
    referenceType: string | null = null,
    referenceRevision: string | null = null,
  ): Promise<void> {
    await this.tx.syntheticCaseAuditEvent.create({
      data: {
        caseId,
        caseKey,
        action,
        attemptedAction,
        referenceKey,
        referenceType,
        referenceRevision,
        actorRef,
        outcome: "ALLOWED",
        syntheticOnly: true,
      },
    });
  }

  private async readById(caseId: string): Promise<SyntheticCaseRecord> {
    const record = await this.tx.syntheticCase.findUnique({
      where: { id: caseId },
      include: includeCase,
    });
    if (!record) throw new Error("Synthetic case disappeared in transaction");
    return mapCase(record);
  }
}
