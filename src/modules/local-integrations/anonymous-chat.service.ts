import { createHash, randomUUID } from "node:crypto";
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import type { AnonymousChatReport } from "./anonymous-chat.contract.js";

const fingerprint = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

@Injectable()
export class AnonymousChatService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async accept(input: AnonymousChatReport, serviceRef: string) {
    const digest = fingerprint(input);
    const existing = await this.prisma.anonymousChatSourceReport.findUnique({
      where: { reportId: input.reportId },
    });
    if (existing) {
      if (
        existing.fingerprint !== digest ||
        existing.sourceServiceRef !== serviceRef
      )
        throw new ConflictException("Report reference conflict");
      return {
        reportId: existing.reportId,
        caseId: existing.caseId,
        status: "duplicate" as const,
      };
    }
    const caseId = randomUUID();
    try {
      const row = await this.prisma.anonymousChatSourceReport.create({
        data: {
          reportId: input.reportId,
          roomRef: input.roomRef,
          messageRefs: input.messageRefs,
          category: input.category,
          sourceRevision: input.sourceRevision,
          sourceServiceRef: serviceRef,
          caseId,
          fingerprint: digest,
        },
      });
      return {
        reportId: row.reportId,
        caseId: row.caseId,
        status: "accepted" as const,
      };
    } catch (error) {
      const raced = await this.prisma.anonymousChatSourceReport.findUnique({
        where: { reportId: input.reportId },
      });
      if (
        raced?.fingerprint === digest &&
        raced.sourceServiceRef === serviceRef
      )
        return {
          reportId: raced.reportId,
          caseId: raced.caseId,
          status: "duplicate" as const,
        };
      throw error;
    }
  }

  async read(reportId: string, reader: string) {
    const row = await this.prisma.anonymousChatSourceReport.findUnique({
      where: { reportId },
      include: {
        findings: { orderBy: { revision: "desc" }, take: 1 },
        appeals: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!row || row.sourceServiceRef !== reader) throw new NotFoundException();
    const finding = row.findings[0];
    const appeal = row.appeals[0];
    return {
      reportId: row.reportId,
      roomRef: row.roomRef,
      caseId: row.caseId,
      decisionRevision: finding?.revision ?? null,
      outcome: finding?.outcome ?? null,
      findingId: finding?.id ?? null,
      policyRef: finding?.policyRef ?? null,
      responsibleParty: finding?.responsibleParty ?? null,
      appealState: !appeal
        ? "NONE"
        : appeal.correction === "UPHOLD"
          ? "UPHELD"
          : appeal.correction === "REVERSE"
            ? "REVERSED"
            : "MODIFIED",
    };
  }

  async find(
    reportId: string,
    input: {
      outcome: string;
      policyRef: string;
      reviewerRef: string;
      responsibleParty: string | null;
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.anonymousChatSourceReport.findUnique({
        where: { reportId },
      });
      if (!row) throw new NotFoundException();
      const prior = await tx.anonymousChatFinding.findFirst({
        where: { reportId },
        orderBy: { revision: "desc" },
      });
      if (
        input.reviewerRef === row.sourceServiceRef ||
        prior?.reviewerRef === input.reviewerRef
      )
        throw new ForbiddenException("Independent reviewer required");
      return tx.anonymousChatFinding.create({
        data: { reportId, revision: (prior?.revision ?? 0) + 1, ...input },
      });
    });
  }

  async appealRevision(
    reportId: string,
    input: {
      appealId: string;
      expectedDecisionRevision: number;
      correction: string;
      replacementFindingId?: string | undefined;
      reviewerRef: string;
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      const report = await tx.anonymousChatSourceReport.findUnique({
        where: { reportId },
      });
      if (!report) throw new NotFoundException();
      const latest = await tx.anonymousChatFinding.findFirst({
        where: { reportId },
        orderBy: { revision: "desc" },
      });
      if ((latest?.revision ?? 0) !== input.expectedDecisionRevision)
        throw new ConflictException("Decision revision changed");
      if (
        latest?.reviewerRef === input.reviewerRef ||
        input.reviewerRef === report.sourceServiceRef
      )
        throw new ForbiddenException("Independent appeal reviewer required");
      if (!latest) throw new ConflictException("No adverse decision to appeal");
      let nextOutcome = latest.outcome;
      let nextPolicyRef = latest.policyRef;
      let nextResponsibleParty = latest.responsibleParty;
      if (input.correction === "REVERSE") {
        nextOutcome = "NOT_RESPONSIBLE";
        nextResponsibleParty = null;
      } else if (input.correction === "MODIFY") {
        if (!input.replacementFindingId)
          throw new ConflictException("Replacement finding required");
        const replacement = await tx.anonymousChatFinding.findFirst({
          where: { id: input.replacementFindingId, reportId },
        });
        if (!replacement)
          throw new ConflictException(
            "Replacement finding does not belong to this case",
          );
        nextOutcome = replacement.outcome;
        nextPolicyRef = replacement.policyRef;
        nextResponsibleParty = replacement.responsibleParty;
      }
      await tx.anonymousChatFinding.create({
        data: {
          reportId,
          revision: latest.revision + 1,
          outcome: nextOutcome,
          policyRef: nextPolicyRef,
          reviewerRef: input.reviewerRef,
          responsibleParty: nextResponsibleParty,
        },
      });
      return tx.anonymousChatAppealRevision.create({
        data: {
          reportId,
          ...input,
          expectedDecisionRevision: latest.revision,
          replacementFindingId: input.replacementFindingId ?? null,
        },
      });
    });
  }
}
