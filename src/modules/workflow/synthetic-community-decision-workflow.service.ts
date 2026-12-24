import { createHash } from "node:crypto";
import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { z } from "zod";
import type { SyntheticCasePrincipal } from "../cases/application/case-authorization.port.js";
import { CaseManagementService } from "../cases/application/case-management.service.js";
import { SyntheticCommunityReportIntakeService } from "../cases/application/synthetic-community-report-intake.service.js";
import { syntheticCommunityReportHandoffSchema } from "../cases/domain/community-report-handoff.js";
import type { SyntheticReportIntakeResult } from "../cases/domain/community-report-handoff.js";
import type { SyntheticCaseRecord } from "../cases/application/case.repository.js";
import { SyntheticDecisionWorkflowService } from "../decisioning/application/synthetic-decision-workflow.service.js";
import type { SyntheticDecisionBundle } from "../decisioning/application/decision.repository.js";
import type { SyntheticDecisionResult } from "../decisioning/domain/contracts.js";
import type { SyntheticEvidenceReference } from "../cases/domain/case.js";

export const syntheticCommunityWorkflowRequestSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    handoff: syntheticCommunityReportHandoffSchema,
    assessmentFixture: z.enum(["FINDING_PRESENT", "FINDING_ABSENT"]),
    evidenceFixture: z
      .enum([
        "AVAILABLE",
        "MISSING",
        "STALE",
        "UNAVAILABLE",
        "CONFLICTING",
        "INCOMPLETE",
      ])
      .default("AVAILABLE"),
  })
  .strict();

export type SyntheticCommunityDecisionWorkflowRequest = z.infer<
  typeof syntheticCommunityWorkflowRequestSchema
>;

export type SyntheticCommunityDecisionWorkflowResult =
  | {
      readonly status: "PROCESSED";
      readonly intakeStatus: "ACCEPTED" | "DUPLICATE";
      readonly case: Pick<
        SyntheticCaseRecord,
        | "caseKey"
        | "revision"
        | "purpose"
        | "syntheticOnly"
        | "sourceReferences"
      >;
      readonly assessment: SyntheticDecisionBundle["assessment"];
      readonly decision: SyntheticDecisionResult;
      readonly stored: SyntheticDecisionBundle;
    }
  | {
      readonly status: "INTAKE_NOT_READY";
      readonly intake: Exclude<
        SyntheticReportIntakeResult,
        { status: "ACCEPTED" | "DUPLICATE" }
      >;
    };

/*
 * Intake state is preserved as a typed outcome. A pending or unavailable inbox
 * result must never be turned into an implicit decision attempt.
 */
/**
 * Local application orchestration for synthetic Community references.
 * It has no source adapter, public route, policy activation or enforcement port.
 */
@Injectable()
export class SyntheticCommunityDecisionWorkflowService {
  constructor(
    @Inject(CaseManagementService)
    private readonly cases: CaseManagementService,
    @Inject(SyntheticCommunityReportIntakeService)
    private readonly intake: SyntheticCommunityReportIntakeService,
    @Inject(SyntheticDecisionWorkflowService)
    private readonly decisions: SyntheticDecisionWorkflowService,
  ) {}

  async execute(
    input: unknown,
    principal: SyntheticCasePrincipal,
    callerRef: unknown,
  ): Promise<SyntheticCommunityDecisionWorkflowResult> {
    const request = syntheticCommunityWorkflowRequestSchema.parse(input);
    const parsedCaller = z
      .string()
      .regex(/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/)
      .parse(callerRef);
    if (
      principal.actorRef !== parsedCaller ||
      principal.role !== "SYNTHETIC_ADMIN"
    ) {
      throw new ForbiddenException(
        "Synthetic workflow caller is not authorized",
      );
    }

    const intake = await this.intake.accept(request.handoff, principal);
    if (intake.status !== "ACCEPTED" && intake.status !== "DUPLICATE") {
      return { status: "INTAKE_NOT_READY", intake };
    }

    const caseRecord = await this.cases.get(intake.caseKey, principal);
    if (!caseRecord)
      throw new Error("Synthetic case was not found after intake");
    const reportHash = createHash("sha256")
      .update(request.handoff.eventRef)
      .digest("hex")
      .slice(0, 24);
    const evidenceKey = `synthetic:evidence:${reportHash}`;
    const evidenceReference: SyntheticEvidenceReference = {
      evidenceKey,
      referenceKind: "SOURCE_RECORD_REF",
      source: {
        sourceSystem: "synthetic-test",
        recordType: "synthetic:community-report:v1",
        localId: request.handoff.reportRef,
      },
    };
    const linkedCase = caseRecord.evidenceReferences.some(
      (item) => item.evidenceKey === evidenceKey,
    )
      ? caseRecord
      : await this.cases.addEvidenceReference(
          caseRecord.caseKey,
          evidenceReference,
          principal,
        );
    const evidenceObservations =
      request.evidenceFixture === "MISSING"
        ? []
        : [
            {
              evidenceKey,
              sourceRef: request.handoff.reportRef,
              expectedRevision: "synthetic:revision:1",
              ...(request.evidenceFixture === "STALE"
                ? { observedRevision: "synthetic:revision:older" }
                : request.evidenceFixture !== "INCOMPLETE"
                  ? { observedRevision: "synthetic:revision:1" }
                  : {}),
              availability: request.evidenceFixture,
            },
          ];

    const workflow = await this.decisions.execute(
      {
        contractVersion: "1.0",
        requestRef: `synthetic:decision-request:${reportHash}`,
        idempotencyKey: request.handoff.eventRef,
        assessment: {
          contractVersion: "1.0",
          assessmentId: `synthetic:assessment:${reportHash}`,
          subject: {
            sourceSystem: "synthetic-test",
            kind: "COLLECTIVE_ENTITY",
            localId: request.handoff.communityRef,
            revision: "synthetic:revision:1",
          },
          source: {
            sourceSystem: "synthetic-test",
            recordType: "synthetic:community-report:v1",
            localId: request.handoff.reportRef,
            revision: "synthetic:revision:1",
          },
          fixture: request.assessmentFixture,
        },
        policyBinding: {
          policyId: "synthetic:policy:vertical-slice",
          policyKey: "synthetic.test.vertical-slice",
          version: 3,
        },
        evidenceObservations,
        contextRequest: {
          contractVersion: "1.0",
          requestRef: `synthetic:context-request:${reportHash}`,
          purpose: "SYNTHETIC_CASE_REVIEW",
          sourceSystem: "synthetic-test",
          subjectRef: request.handoff.communityRef,
          sourceRef: request.handoff.reportRef,
          expectedRevision: "synthetic:revision:1",
          requestedFields: ["subjectRef", "sourceRef", "revision"],
        },
      },
      parsedCaller,
      { caseKey: linkedCase.caseKey, revision: linkedCase.revision },
    );

    return {
      status: "PROCESSED",
      intakeStatus: intake.status,
      case: {
        caseKey: caseRecord.caseKey,
        revision: linkedCase.revision,
        purpose: caseRecord.purpose,
        syntheticOnly: caseRecord.syntheticOnly,
        sourceReferences: caseRecord.sourceReferences,
      },
      assessment: workflow.stored.assessment,
      decision: workflow.evaluation,
      stored: workflow.stored,
    };
  }
}
