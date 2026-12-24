import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "../../../generated/prisma/client.js";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import { z } from "zod";
import { syntheticContextResultSchema } from "../../context/application/synthetic-context-access.js";
import type {
  LinkedDecisionLookup,
  LinkedDecisionStatus,
  RecordSyntheticDecisionInput,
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
import { syntheticDecisionResultSchema } from "../domain/contracts.js";
import { boundSyntheticFindings } from "../domain/finding-records.js";
import { syntheticCaseKeySchema } from "../../cases/domain/case.js";

const syntheticRef = z
  .string()
  .regex(/^synthetic:[a-z0-9][a-z0-9:._/-]{0,120}$/);
const syntheticCaller = z
  .string()
  .regex(/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/);

type DecisionWithDetails = Prisma.SyntheticDecisionRecordGetPayload<{
  include: {
    assessment: { include: { findings: true } };
    auditEvents: { orderBy: { sequence: "asc" } };
  };
}>;

function json(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

function mapDecision(row: DecisionWithDetails): SyntheticDecisionRecord {
  return {
    recordType: "DECISION",
    ...(row.caseKey ? { caseKey: row.caseKey } : {}),
    ...(row.caseRevision !== null ? { caseRevision: row.caseRevision } : {}),
    decisionId: row.decisionId,
    requestRef: row.requestRef,
    idempotencyKey: row.idempotencyKey,
    callerRef: row.callerRef,
    subjectRef: row.subjectRef,
    subjectRevision: row.subjectRevision,
    sourceRef: row.sourceRef,
    sourceRevision: row.sourceRevision,
    assessmentId: row.assessmentId,
    policyId: row.policyId,
    policyVersion: row.policyVersion,
    policyBindings:
      row.policyBindings as unknown as SyntheticDecisionRecord["policyBindings"],
    policySnapshotFingerprint: row.policySnapshotFingerprint,
    contextStatus:
      row.contextStatus as SyntheticDecisionRecord["contextStatus"],
    evidenceIntegrity:
      row.evidenceIntegrity as SyntheticDecisionRecord["evidenceIntegrity"],
    outcome: row.outcome as SyntheticDecisionRecord["outcome"],
    supersedesDecisionId: row.supersedesDecisionId,
    syntheticOnly: true,
  };
}

function mapAssessment(row: NonNullable<DecisionWithDetails["assessment"]>) {
  return {
    recordType: "ASSESSMENT" as const,
    assessmentId: row.assessmentId,
    decisionId: row.decisionId,
    status: row.status as SyntheticDecisionBundle["assessment"]["status"],
    findingCount: row.findingCount,
    findingOutcomes: row.findingOutcomes as readonly string[],
    providerRef: row.providerRef,
    providerVersion: row.providerVersion,
    ruleVersion: row.ruleVersion,
    completeness:
      row.completeness as SyntheticDecisionBundle["assessment"]["completeness"],
    uncertainty:
      row.uncertainty as SyntheticDecisionBundle["assessment"]["uncertainty"],
    sourceRef: row.sourceRef,
    sourceRevision: row.sourceRevision,
    findings: row.findings.map((finding) => ({
      recordType: "FINDING" as const,
      assessmentId: finding.assessmentId,
      ordinal: finding.ordinal,
      categoryId: finding.categoryId,
      outcome: finding.outcome as "PRESENT" | "ABSENT" | "INDETERMINATE",
      sourceRef: finding.sourceRef,
      sourceRevision: finding.sourceRevision,
      syntheticOnly: true as const,
    })),
    syntheticOnly: true as const,
  };
}

function mapAudit(
  row: DecisionWithDetails["auditEvents"][number],
): SyntheticDecisionAuditEvent {
  return {
    sequence: row.sequence,
    eventType: row.eventType,
    callerRef: row.callerRef,
    requestRef: row.requestRef,
    decisionId: row.decisionId,
    contextStatus:
      row.contextStatus as SyntheticDecisionAuditEvent["contextStatus"],
    fieldsRequested: row.fieldsRequested as readonly string[],
    outcome: row.outcome,
    occurredAt: row.occurredAt.toISOString(),
    syntheticOnly: true,
  };
}

const detailInclude = {
  assessment: {
    include: { findings: { orderBy: { ordinal: "asc" as const } } },
  },
  auditEvents: { orderBy: { sequence: "asc" as const } },
};

function mapBundle(
  row: DecisionWithDetails,
  replayed: boolean,
): SyntheticDecisionBundle {
  if (!row.assessment) throw new Error("Stored assessment record is missing");
  return {
    decision: mapDecision(row),
    assessment: mapAssessment(row.assessment),
    evaluation: syntheticDecisionResultSchema.parse(row.evaluation),
    auditEvents: row.auditEvents.map(mapAudit),
    replayed,
  };
}

/** PostgreSQL repository for synthetic decision verification only. */
@Injectable()
export class PrismaSyntheticDecisionRepository implements SyntheticDecisionRepository {
  async findLinked(
    input: LinkedDecisionLookup,
  ): Promise<LinkedDecisionStatus | null> {
    syntheticCaller.parse(input.callerRef);
    syntheticCaseKeySchema.parse(input.caseKey);
    for (const ref of [
      input.requestRef,
      input.idempotencyKey,
      input.subjectRef,
      input.subjectRevision,
      input.sourceRef,
      input.sourceRevision,
    ])
      syntheticRef.parse(ref);
    const row = await this.prisma.syntheticDecisionRecord.findUnique({
      where: this.uniqueRequest(input),
      select: {
        decisionId: true,
        outcome: true,
        caseKey: true,
        requestRef: true,
        subjectRevision: true,
        sourceRevision: true,
        syntheticOnly: true,
      },
    });
    if (
      !row ||
      !row.syntheticOnly ||
      row.caseKey !== input.caseKey ||
      row.requestRef !== input.requestRef ||
      row.subjectRevision !== input.subjectRevision ||
      row.sourceRevision !== input.sourceRevision
    )
      return null;
    return {
      decisionId: row.decisionId,
      outcome: row.outcome as LinkedDecisionStatus["outcome"],
    };
  }
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async resolveExisting(input: {
    callerRef: string;
    idempotencyKey: string;
    subjectRef: string;
    sourceRef: string;
    requestFingerprint: string;
    requestRef: string;
  }): Promise<SyntheticDecisionBundle | null> {
    syntheticCaller.parse(input.callerRef);
    syntheticRef.parse(input.idempotencyKey);
    syntheticRef.parse(input.subjectRef);
    syntheticRef.parse(input.sourceRef);
    if (!/^[a-f0-9]{64}$/.test(input.requestFingerprint)) {
      throw new Error("Decision request fingerprint is invalid");
    }
    const result = await this.prisma.$transaction(async (tx) => {
      await this.lockSubject(
        tx,
        input.callerRef,
        input.subjectRef,
        input.sourceRef,
      );
      const row = await tx.syntheticDecisionRecord.findUnique({
        where: this.uniqueRequest(input),
        include: detailInclude,
      });
      if (!row) return { kind: "missing" as const };
      if (row.requestFingerprint !== input.requestFingerprint) {
        await this.appendAudit(tx, row, {
          eventType: "IDEMPOTENCY_CONFLICT",
          callerRef: input.callerRef,
          requestRef: input.requestRef,
          decisionId: null,
          contextStatus:
            row.contextStatus as SyntheticDecisionAuditEvent["contextStatus"],
          fieldsRequested: this.fieldsFrom(row),
          outcome: "CONFLICT",
        });
        return { kind: "conflict" as const };
      }
      await this.appendAudit(tx, row, {
        eventType: "DECISION_REPLAYED",
        callerRef: input.callerRef,
        requestRef: input.requestRef,
        decisionId: row.decisionId,
        contextStatus:
          row.contextStatus as SyntheticDecisionAuditEvent["contextStatus"],
        fieldsRequested: this.fieldsFrom(row),
        outcome: "REPLAYED",
      });
      return {
        kind: "found" as const,
        row: await tx.syntheticDecisionRecord.findUniqueOrThrow({
          where: { id: row.id },
          include: detailInclude,
        }),
      };
    });
    if (result.kind === "conflict")
      throw new DecisionIdempotencyConflictError();
    return result.kind === "found" ? mapBundle(result.row, true) : null;
  }

  async record(
    input: RecordSyntheticDecisionInput,
  ): Promise<SyntheticDecisionBundle> {
    const decision = syntheticDecisionResultSchema.parse(input.decision);
    syntheticCaller.parse(input.callerRef);
    syntheticRef.parse(input.idempotencyKey);
    const context = syntheticContextResultSchema.parse(input.context);
    if (context.audit.callerRef !== input.callerRef) {
      throw new Error("Decision context principal does not match caller");
    }
    if (!/^[a-f0-9]{64}$/.test(input.requestFingerprint)) {
      throw new Error("Decision request fingerprint is invalid");
    }
    const request = {
      callerRef: input.callerRef,
      subjectRef: decision.subject.localId,
      sourceRef: decision.source.localId,
      idempotencyKey: input.idempotencyKey,
    };
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        await this.lockSubject(
          tx,
          request.callerRef,
          request.subjectRef,
          request.sourceRef,
        );
        const existing = await tx.syntheticDecisionRecord.findUnique({
          where: this.uniqueRequest(request),
          include: detailInclude,
        });
        if (existing) {
          const type =
            existing.requestFingerprint === input.requestFingerprint
              ? "DECISION_REPLAYED"
              : "IDEMPOTENCY_CONFLICT";
          await this.appendAudit(tx, existing, {
            eventType: type,
            callerRef: input.callerRef,
            requestRef: decision.requestRef,
            decisionId:
              type === "DECISION_REPLAYED" ? existing.decisionId : null,
            contextStatus:
              existing.contextStatus as SyntheticDecisionAuditEvent["contextStatus"],
            fieldsRequested: input.context.audit.requestedFields,
            outcome: type === "DECISION_REPLAYED" ? "REPLAYED" : "CONFLICT",
          });
          return {
            kind:
              type === "DECISION_REPLAYED"
                ? ("replay" as const)
                : ("conflict" as const),
            row: await tx.syntheticDecisionRecord.findUniqueOrThrow({
              where: { id: existing.id },
              include: detailInclude,
            }),
          };
        }

        if (input.caseKey) {
          const caseKey = syntheticCaseKeySchema.parse(input.caseKey);
          const rows = await tx.$queryRaw<
            Array<{ revision: number; status: string }>
          >`
            SELECT revision, status::text AS status FROM synthetic_case
            WHERE case_key = ${caseKey} FOR UPDATE
          `;
          if (
            rows.length !== 1 ||
            rows[0]!.status !== "OPEN" ||
            rows[0]!.revision !== input.caseRevision
          ) {
            return { kind: "revision-conflict" as const };
          }
        } else if (input.caseRevision !== undefined) {
          return { kind: "revision-conflict" as const };
        }

        const prior = input.supersedesDecisionId
          ? await tx.syntheticDecisionRecord.findUnique({
              where: { decisionId: input.supersedesDecisionId },
            })
          : null;
        if (
          input.supersedesDecisionId &&
          (!prior ||
            prior.callerRef !== input.callerRef ||
            prior.subjectRef !== decision.subject.localId ||
            prior.sourceRef !== decision.source.localId ||
            prior.subjectRevision !== decision.subject.revision ||
            prior.sourceRevision !== decision.source.revision)
        )
          return { kind: "revision-conflict" as const };
        if (
          prior &&
          (await tx.syntheticDecisionRecord.findFirst({
            where: { supersedesDecisionId: prior.decisionId },
            select: { id: true },
          }))
        )
          return { kind: "revision-conflict" as const };

        const assessment =
          decision.assessment?.status === "AVAILABLE"
            ? decision.assessment.assessment
            : null;
        const created = await tx.syntheticDecisionRecord.create({
          data: {
            decisionId: decision.decisionId,
            requestRef: decision.requestRef,
            idempotencyKey: input.idempotencyKey,
            callerRef: input.callerRef,
            subjectRef: decision.subject.localId,
            subjectRevision: decision.provenance.subjectRevision,
            sourceRef: decision.source.localId,
            sourceRevision: decision.provenance.sourceRevision,
            assessmentId: decision.assessmentId,
            policyId: decision.policyBinding.policyId,
            policyVersion: decision.policyBinding.version,
            policyBindings: json(decision.policyBindings),
            policySnapshotFingerprint:
              decision.provenance.policySnapshotFingerprint,
            contextStatus: input.context.status,
            evidenceIntegrity: json(decision.evidenceIntegrity),
            outcome: decision.outcome,
            evaluation: json(decision),
            requestFingerprint: input.requestFingerprint,
            supersedesDecisionId: input.supersedesDecisionId ?? null,
            caseKey: input.caseKey
              ? syntheticCaseKeySchema.parse(input.caseKey)
              : null,
            caseRevision: input.caseRevision ?? null,
            syntheticOnly: true,
          },
        });
        await tx.syntheticAssessmentRecord.create({
          data: {
            assessmentId: decision.assessmentId,
            decisionId: decision.decisionId,
            status: decision.assessment?.status ?? "UNAVAILABLE",
            findingCount: assessment?.findings.length ?? 0,
            findingOutcomes: json(
              assessment?.findings.map((finding) => finding.outcome) ?? [],
            ),
            providerRef:
              decision.assessment?.providerRef ??
              "synthetic:provider:not-invoked",
            providerVersion: decision.assessment?.providerVersion ?? "0.0.0",
            ruleVersion:
              decision.assessment?.ruleVersion ??
              "synthetic:rules:not-invoked:v1",
            completeness: decision.assessment?.completeness ?? "UNAVAILABLE",
            uncertainty: decision.assessment?.uncertainty ?? "PRESENT",
            sourceRef: decision.source.localId,
            sourceRevision: decision.provenance.sourceRevision,
            syntheticOnly: true,
          },
        });
        const findings = boundSyntheticFindings(decision);
        if (findings.length) {
          await tx.syntheticFindingRecord.createMany({
            data: findings.map((finding) => ({
              assessmentId: finding.assessmentId,
              ordinal: finding.ordinal,
              categoryId: finding.categoryId,
              outcome: finding.outcome,
              sourceRef: finding.sourceRef,
              sourceRevision: finding.sourceRevision,
              syntheticOnly: true,
            })),
          });
        }
        await this.appendAudit(tx, created, {
          eventType: "CONTEXT_ACCESS_RECORDED",
          callerRef: input.callerRef,
          requestRef: decision.requestRef,
          decisionId: null,
          contextStatus: input.context.status,
          fieldsRequested: input.context.audit.requestedFields,
          outcome: input.context.status,
        });
        await this.appendAudit(tx, created, {
          eventType: "DECISION_RECORDED",
          callerRef: input.callerRef,
          requestRef: decision.requestRef,
          decisionId: decision.decisionId,
          contextStatus: input.context.status,
          fieldsRequested: input.context.audit.requestedFields,
          outcome: decision.outcome,
        });
        if (prior) {
          await this.appendAudit(tx, prior, {
            eventType: "DECISION_SUPERSEDED",
            callerRef: input.callerRef,
            requestRef: decision.requestRef,
            decisionId: decision.decisionId,
            contextStatus:
              prior.contextStatus as SyntheticDecisionAuditEvent["contextStatus"],
            fieldsRequested: input.context.audit.requestedFields,
            outcome: "SUPERSEDED_BY_NEW_DECISION",
          });
        }
        return {
          kind: "created" as const,
          row: await tx.syntheticDecisionRecord.findUniqueOrThrow({
            where: { id: created.id },
            include: detailInclude,
          }),
        };
      });

      if (result.kind === "conflict")
        throw new DecisionIdempotencyConflictError();
      if (result.kind === "revision-conflict")
        throw new DecisionRevisionConflictError();
      return mapBundle(result.row, result.kind === "replay");
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new DecisionIdentityConflictError();
      }
      throw error;
    }
  }

  async history(input: {
    callerRef: string;
    subjectRef: string;
  }): Promise<SyntheticDecisionHistory> {
    syntheticCaller.parse(input.callerRef);
    syntheticRef.parse(input.subjectRef);
    const rows = await this.prisma.syntheticDecisionRecord.findMany({
      where: { callerRef: input.callerRef, subjectRef: input.subjectRef },
      include: detailInclude,
      orderBy: [{ createdAt: "asc" }, { decisionId: "asc" }],
    });
    const decisions = rows.map(mapDecision);
    const auditEvents = rows
      .flatMap((row) => row.auditEvents.map(mapAudit))
      .sort(
        (left, right) =>
          left.occurredAt.localeCompare(right.occurredAt) ||
          left.sequence - right.sequence,
      )
      .map((event, index) => ({ ...event, sequence: index + 1 }));
    return {
      subjectRef: input.subjectRef,
      decisions,
      auditEvents,
      syntheticOnly: true,
    };
  }

  private uniqueRequest(input: {
    callerRef: string;
    subjectRef: string;
    sourceRef: string;
    idempotencyKey: string;
  }) {
    return {
      callerRef_subjectRef_sourceRef_idempotencyKey: {
        callerRef: input.callerRef,
        subjectRef: input.subjectRef,
        sourceRef: input.sourceRef,
        idempotencyKey: input.idempotencyKey,
      },
    };
  }

  private async lockSubject(
    tx: Prisma.TransactionClient,
    callerRef: string,
    subjectRef: string,
    sourceRef: string,
  ): Promise<void> {
    const lockKey = createHash("sha256")
      .update([callerRef, subjectRef, sourceRef].join("\u0000"))
      .digest("hex");
    await tx.$queryRaw<Array<{ locked: number }>>`
      SELECT 1::int AS locked
      FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))) AS lock_result
    `;
  }

  private async appendAudit(
    tx: Prisma.TransactionClient,
    row: { id: string },
    input: Omit<
      SyntheticDecisionAuditEvent,
      "sequence" | "occurredAt" | "syntheticOnly"
    >,
  ): Promise<void> {
    const sequence =
      (await tx.syntheticDecisionAuditEvent.count({
        where: { decisionRecordId: row.id },
      })) + 1;
    await tx.syntheticDecisionAuditEvent.create({
      data: {
        decisionRecordId: row.id,
        sequence,
        eventType: input.eventType,
        callerRef: input.callerRef,
        requestRef: input.requestRef,
        decisionId: input.decisionId,
        contextStatus: input.contextStatus,
        fieldsRequested: json(input.fieldsRequested),
        outcome: input.outcome,
        syntheticOnly: true,
      },
    });
  }

  private fieldsFrom(row: DecisionWithDetails): readonly string[] {
    return (
      (row.auditEvents[0]?.fieldsRequested as readonly string[] | undefined) ??
      []
    );
  }
}
