import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import type { LocalReport } from "./source-report.contract.js";

function caseKeyFor(source: string, reportRef: string): string {
  return (
    "synthetic:case:" +
    createHash("sha256")
      .update(JSON.stringify([source, reportRef]))
      .digest("hex")
      .slice(0, 32)
  );
}
export function localCaseKey(report: LocalReport): string {
  return caseKeyFor(report.source, report.reportRef);
}
export function localRequestIdentity(report: LocalReport) {
  const hash = createHash("sha256")
    .update(JSON.stringify([report.source, report.reportRef]))
    .digest("hex")
    .slice(0, 32);
  return {
    requestRef: "synthetic:decision-request:" + hash,
    idempotencyKey: "synthetic:source-request:" + hash,
    assessmentId: "synthetic:assessment:" + hash,
    contextRef: "synthetic:context-request:" + hash,
  };
}
function assertActor(actorRef: string) {
  if (!/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/.test(actorRef))
    throw new Error("Invalid synthetic actor");
}
function fingerprint(report: LocalReport): string {
  return createHash("sha256").update(JSON.stringify(report)).digest("hex");
}

@Injectable()
export class LocalSourceInboxRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async claim(report: LocalReport, actorRef: string) {
    assertActor(actorRef);
    return this.prisma.$transaction(async (tx) => {
      const lock = JSON.stringify([report.source, report.reportRef]);
      await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(hashtextextended(${lock}, 0))) AS l`;
      const key = {
        source_reportRef: {
          source: report.source,
          reportRef: report.reportRef,
        },
      };
      let row = await tx.syntheticLocalSourceInbox.findUnique({ where: key });
      if (!row) {
        row = await tx.syntheticLocalSourceInbox.create({
          data: {
            source: report.source,
            reportRef: report.reportRef,
            scopeRef: report.scopeRef,
            messageRef: report.messageRef ?? null,
            sourceRevision: report.revision ?? null,
            fingerprint: fingerprint(report),
            submitterRef: actorRef,
          },
        });
        await tx.syntheticLocalSourceInboxEvent.create({
          data: { inboxId: row.id, attempt: 0, eventType: "RECEIVED" },
        });
      }
      if (!row.submitterRef)
        return { status: "RECONCILIATION_REQUIRED" } as const;
      if (row.submitterRef !== actorRef) return { status: "DENIED" } as const;
      if (row.fingerprint !== fingerprint(report))
        return { status: "CONFLICT" } as const;
      if (row.status === "ACCEPTED")
        return { status: "DUPLICATE", caseKey: row.caseKey! } as const;
      if (row.status === "TERMINAL_FAILURE")
        return { status: "TERMINAL_FAILURE" } as const;
      const now = new Date();
      if (
        (row.leaseUntil && row.leaseUntil > now) ||
        (row.retryAt && row.retryAt > now)
      )
        return { status: "PENDING" } as const;
      if (row.attempt >= 5) {
        const existing = await tx.syntheticCase.findUnique({
          where: { caseKey: localCaseKey(report) },
          select: { caseKey: true },
        });
        const status = existing ? "ACCEPTED" : "TERMINAL_FAILURE";
        await tx.syntheticLocalSourceInbox.update({
          where: { id: row.id },
          data: {
            status,
            caseKey: existing?.caseKey ?? null,
            leaseUntil: null,
            retryAt: null,
          },
        });
        await tx.syntheticLocalSourceInboxEvent.create({
          data: { inboxId: row.id, attempt: row.attempt, eventType: status },
        });
        return existing
          ? ({ status: "DUPLICATE", caseKey: existing.caseKey } as const)
          : ({ status: "TERMINAL_FAILURE" } as const);
      }
      const attempt = row.attempt + 1;
      await tx.syntheticLocalSourceInbox.update({
        where: { id: row.id },
        data: {
          attempt,
          leaseUntil: new Date(Date.now() + 30_000),
          retryAt: null,
        },
      });
      await tx.syntheticLocalSourceInboxEvent.create({
        data: { inboxId: row.id, attempt, eventType: "CLAIMED" },
      });
      return { status: "CLAIMED", id: row.id, attempt } as const;
    });
  }

  async finish(id: string, attempt: number, caseKey: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const inbox = await tx.syntheticLocalSourceInbox.findUnique({
        where: { id },
        select: { source: true, reportRef: true },
      });
      if (!inbox || caseKeyFor(inbox.source, inbox.reportRef) !== caseKey)
        throw new Error("Case binding mismatch");
      const found = await tx.syntheticCase.findUnique({
        where: { caseKey },
        select: { caseKey: true },
      });
      if (!found) throw new Error("Case not committed");
      const changed = await tx.syntheticLocalSourceInbox.updateMany({
        where: {
          id,
          attempt,
          status: "PENDING",
          leaseUntil: { gt: new Date() },
        },
        data: { status: "ACCEPTED", caseKey, leaseUntil: null, retryAt: null },
      });
      if (changed.count)
        await tx.syntheticLocalSourceInboxEvent.create({
          data: { inboxId: id, attempt, eventType: "ACCEPTED" },
        });
      return changed.count === 1;
    });
  }

  async retry(id: string, attempt: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.syntheticLocalSourceInbox.updateMany({
        where: {
          id,
          attempt,
          status: "PENDING",
          leaseUntil: { gt: new Date() },
        },
        data: {
          leaseUntil: null,
          retryAt: new Date(
            Date.now() + Math.min(60_000, 1000 * 2 ** (attempt - 1)),
          ),
        },
      });
      if (changed.count)
        await tx.syntheticLocalSourceInboxEvent.create({
          data: { inboxId: id, attempt, eventType: "RETRYABLE_FAILURE" },
        });
    });
  }

  async status(report: LocalReport, actorRef: string) {
    assertActor(actorRef);
    const row = await this.prisma.syntheticLocalSourceInbox.findUnique({
      where: {
        source_reportRef: {
          source: report.source,
          reportRef: report.reportRef,
        },
      },
      select: {
        status: true,
        caseKey: true,
        attempt: true,
        fingerprint: true,
        submitterRef: true,
        retryAt: true,
      },
    });
    if (!row) return null;
    if (!row.submitterRef)
      return { status: "RECONCILIATION_REQUIRED" } as const;
    if (row.submitterRef !== actorRef) return { status: "DENIED" } as const;
    if (row.fingerprint !== fingerprint(report))
      return { status: "CONFLICT" } as const;
    return {
      status: row.status,
      caseKey: row.caseKey,
      attempt: row.attempt,
      retryAt: row.retryAt,
    };
  }
}
