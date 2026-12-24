import { Inject, Injectable } from "@nestjs/common";
import { CaseManagementService } from "../cases/application/case-management.service.js";
import { SyntheticDecisionWorkflowService } from "../decisioning/application/synthetic-decision-workflow.service.js";
import {
  LocalSourceInboxRepository,
  localCaseKey,
  localRequestIdentity,
} from "./local-source-inbox.repository.js";
import {
  checkLocalReference,
  localReportSchema,
} from "./source-report.contract.js";

@Injectable()
export class LocalSourceWorkflowService {
  constructor(
    @Inject(LocalSourceInboxRepository)
    private readonly inbox: LocalSourceInboxRepository,
    @Inject(CaseManagementService)
    private readonly cases: CaseManagementService,
    @Inject(SyntheticDecisionWorkflowService)
    private readonly decisions: SyntheticDecisionWorkflowService,
  ) {}

  async process(input: unknown, actorRef: string) {
    const parsed = localReportSchema.safeParse(input);
    if (!parsed.success)
      return { status: "INVALID", syntheticOnly: true } as const;
    const report = parsed.data;
    const reference = checkLocalReference(report);
    if (reference !== "AVAILABLE")
      return { status: reference, syntheticOnly: true } as const;
    const claim = await this.inbox.claim(report, actorRef);
    if (claim.status !== "CLAIMED" && claim.status !== "DUPLICATE") {
      return { status: claim.status, syntheticOnly: true } as const;
    }
    const caseKey =
      claim.status === "DUPLICATE" ? claim.caseKey : localCaseKey(report);
    const principal = { actorRef, role: "SYNTHETIC_ADMIN" } as const;
    try {
      const record =
        claim.status === "DUPLICATE"
          ? await this.cases.get(caseKey, principal)
          : await this.cases.create(
              {
                caseKey,
                purpose: "TEST_ONLY",
                subjects: [
                  {
                    sourceSystem: "synthetic-test",
                    kind: report.messageRef ? "CONTENT" : "INTERACTION",
                    localId: report.messageRef ?? report.scopeRef,
                    ...(report.revision ? { revision: report.revision } : {}),
                  },
                ],
                sourceReferences: [
                  {
                    sourceSystem: "synthetic-test",
                    recordType: "synthetic:" + report.source + ":report",
                    localId: report.reportRef,
                    ...(report.revision ? { revision: report.revision } : {}),
                  },
                  {
                    sourceSystem: "synthetic-test",
                    recordType: "synthetic:" + report.source + ":scope",
                    localId: report.scopeRef,
                    ...(report.revision ? { revision: report.revision } : {}),
                  },
                ],
              },
              principal,
            );
      if (!record) throw new Error("Case unavailable");
      if (
        claim.status === "CLAIMED" &&
        !(await this.inbox.finish(claim.id, claim.attempt, caseKey))
      ) {
        return { status: "PENDING", syntheticOnly: true } as const;
      }
      if (!report.messageRef || !report.revision) {
        return {
          status: "INCOMPLETE_CONTEXT",
          caseKey,
          syntheticOnly: true,
        } as const;
      }
      const identity = localRequestIdentity(report);
      const workflow = await this.decisions.execute(
        {
          contractVersion: "1.0",
          requestRef: identity.requestRef,
          idempotencyKey: identity.idempotencyKey,
          assessment: {
            contractVersion: "1.0",
            assessmentId: identity.assessmentId,
            subject: {
              sourceSystem: "synthetic-test",
              kind: "CONTENT",
              localId: report.messageRef,
              revision: report.revision,
            },
            source: {
              sourceSystem: "synthetic-test",
              recordType: "synthetic:" + report.source + ":report",
              localId: report.reportRef,
              revision: report.revision,
            },
            fixture: "FINDING_ABSENT",
          },
          policyBinding: {
            policyId: "synthetic:policy:source-slice",
            policyKey: "synthetic.test.source-slice",
            version: 1,
          },
          contextRequest: {
            contractVersion: "1.0",
            requestRef: identity.contextRef,
            purpose: "SYNTHETIC_CASE_REVIEW",
            sourceSystem: "synthetic-test",
            subjectRef: report.messageRef,
            sourceRef: report.reportRef,
            expectedRevision: report.revision,
            requestedFields: ["subjectRef", "sourceRef", "revision"],
          },
        },
        actorRef,
        { caseKey, revision: record.revision },
      );
      return {
        status: claim.status === "DUPLICATE" ? "DUPLICATE" : "ACCEPTED",
        caseKey,
        decisionId: workflow.stored.decision.decisionId,
        outcome: workflow.evaluation.outcome,
        syntheticOnly: true,
      } as const;
    } catch {
      if (claim.status === "CLAIMED")
        await this.inbox.retry(claim.id, claim.attempt);
      return { status: "UNAVAILABLE", syntheticOnly: true } as const;
    }
  }

  async status(input: unknown, actorRef: string) {
    const parsed = localReportSchema.safeParse(input);
    if (!parsed.success)
      return { status: "INVALID", syntheticOnly: true } as const;
    if (checkLocalReference(parsed.data) !== "AVAILABLE")
      return { status: "DENIED", syntheticOnly: true } as const;
    const report = parsed.data;
    const row = await this.inbox.status(report, actorRef);
    if (
      !row ||
      !("caseKey" in row) ||
      !row.caseKey ||
      !report.messageRef ||
      !report.revision
    ) {
      return {
        status: row?.status ?? "NOT_FOUND",
        caseKey: row && "caseKey" in row ? row.caseKey : null,
        decisionStatus:
          row &&
          "caseKey" in row &&
          row.caseKey &&
          (!report.messageRef || !report.revision)
            ? "INCOMPLETE_CONTEXT"
            : "NOT_CHECKED",
        syntheticOnly: true,
      } as const;
    }
    const identity = localRequestIdentity(report);
    const decision = await this.decisions.linkedStatus({
      callerRef: actorRef,
      caseKey: row.caseKey,
      requestRef: identity.requestRef,
      idempotencyKey: identity.idempotencyKey,
      subjectRef: report.messageRef,
      subjectRevision: report.revision,
      sourceRef: report.reportRef,
      sourceRevision: report.revision,
    });
    return {
      status: row.status,
      caseKey: row.caseKey,
      decisionStatus: decision ? "RECORDED" : "NOT_RECORDED",
      ...(decision
        ? { decisionId: decision.decisionId, outcome: decision.outcome }
        : {}),
      syntheticOnly: true,
    } as const;
  }
}
