import { createHash } from "node:crypto";
import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { z } from "zod";
import {
  syntheticContextRequestSchema,
  SyntheticContextAccess,
} from "../../context/application/synthetic-context-access.js";
import { syntheticDecisionRequestSchema } from "../domain/contracts.js";
import type {
  SyntheticAssessmentRequest,
  SyntheticDecisionResult,
} from "../domain/contracts.js";
import { SYNTHETIC_DECISION_REPOSITORY } from "./decision.repository.js";
import type {
  SyntheticDecisionBundle,
  SyntheticDecisionHistory,
  SyntheticDecisionRepository,
} from "./decision.repository.js";
import { SyntheticDecisionPipeline } from "./decision-pipeline.js";
import { syntheticCaseKeySchema } from "../../cases/domain/case.js";

const syntheticRef = z
  .string()
  .regex(/^synthetic:[a-z0-9][a-z0-9:._/-]{0,120}$/);
const workflowAssessmentInputSchema =
  syntheticDecisionRequestSchema.shape.assessment.omit({
    contexts: true,
    contextState: true,
  });

export const syntheticDecisionWorkflowRequestSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    requestRef: syntheticRef,
    idempotencyKey: syntheticRef,
    assessment: workflowAssessmentInputSchema,
    policyBinding: syntheticDecisionRequestSchema.shape.policyBinding,
    evidenceObservations:
      syntheticDecisionRequestSchema.shape.evidenceObservations,
    contextRequest: syntheticContextRequestSchema,
    supersedesDecisionId: syntheticRef.optional(),
  })
  .strict()
  .superRefine((request, context) => {
    if (
      request.contextRequest.subjectRef !==
        request.assessment.subject.localId ||
      request.contextRequest.sourceRef !== request.assessment.source.localId ||
      request.contextRequest.expectedRevision !==
        request.assessment.source.revision
    ) {
      context.addIssue({
        code: "custom",
        path: ["contextRequest"],
        message:
          "context request must bind to the submitted synthetic subject and source",
      });
    }
    if (
      request.contextRequest.requestedFields.length !== 3 ||
      !["subjectRef", "sourceRef", "revision"].every((field) =>
        request.contextRequest.requestedFields.includes(
          field as (typeof request.contextRequest.requestedFields)[number],
        ),
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["contextRequest", "requestedFields"],
        message:
          "synthetic decision composition requires only the three reference fields",
      });
    }
  });

export type SyntheticDecisionWorkflowRequest = z.infer<
  typeof syntheticDecisionWorkflowRequestSchema
>;

export interface SyntheticDecisionWorkflowResult {
  readonly evaluation: SyntheticDecisionResult;
  readonly stored: SyntheticDecisionBundle;
}

@Injectable()
export class SyntheticDecisionWorkflowService {
  constructor(
    @Inject(SyntheticContextAccess)
    private readonly contextAccess: SyntheticContextAccess,
    @Inject(SyntheticDecisionPipeline)
    private readonly pipeline: SyntheticDecisionPipeline,
    @Inject(SYNTHETIC_DECISION_REPOSITORY)
    private readonly repository: SyntheticDecisionRepository,
  ) {}

  async linkedStatus(
    input: import("./decision.repository.js").LinkedDecisionLookup,
  ) {
    z.string()
      .regex(/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/)
      .parse(input.callerRef);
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
    return this.repository.findLinked(input);
  }

  async execute(
    input: unknown,
    authenticatedCallerRef: unknown,
    linkedCase?: { readonly caseKey: string; readonly revision: number },
  ): Promise<SyntheticDecisionWorkflowResult> {
    const request = syntheticDecisionWorkflowRequestSchema.parse(input);
    const callerRef = z
      .string()
      .regex(/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/)
      .parse(authenticatedCallerRef);
    const caseKey =
      linkedCase === undefined
        ? undefined
        : syntheticCaseKeySchema.parse(linkedCase.caseKey);
    if (
      linkedCase &&
      (!Number.isSafeInteger(linkedCase.revision) || linkedCase.revision < 1)
    ) {
      throw new Error("Invalid linked case revision");
    }
    // Recheck authorization on replay before looking up any prior decision.
    if (
      !(await this.contextAccess.permits(request.contextRequest, callerRef))
    ) {
      throw new ForbiddenException("Synthetic decision access denied");
    }
    const requestFingerprint = createHash("sha256")
      .update(JSON.stringify(caseKey ? { request, caseKey } : request))
      .digest("hex");
    const existing = await this.repository.resolveExisting({
      callerRef,
      idempotencyKey: request.idempotencyKey,
      subjectRef: request.assessment.subject.localId,
      sourceRef: request.assessment.source.localId,
      requestFingerprint,
      requestRef: request.requestRef,
    });
    if (existing) {
      return { evaluation: existing.evaluation, stored: existing };
    }
    const context = await this.contextAccess.retrieve(
      request.contextRequest,
      callerRef,
    );
    const contextState: SyntheticAssessmentRequest["contextState"] =
      context.status === "AVAILABLE"
        ? "COMPLETE"
        : context.status === "DENIED"
          ? "DENIED"
          : context.status === "UNAVAILABLE"
            ? "UNAVAILABLE"
            : context.status === "STALE"
              ? "STALE"
              : context.status === "UNSUPPORTED"
                ? "UNSUPPORTED"
                : "INCOMPLETE";
    const contexts: SyntheticAssessmentRequest["contexts"] =
      context.status === "AVAILABLE"
        ? request.contextRequest.requestedFields.map((field) => ({
            ownerSystem: "synthetic-test",
            contextType: `synthetic.${field}`,
            localId: context.fields[field]!,
            revision: context.revision ?? undefined,
          }))
        : [];
    const evaluation = await this.pipeline.execute({
      contractVersion: request.contractVersion,
      requestRef: request.requestRef,
      authorityScopeRef: `synthetic:scope:${createHash("sha256")
        .update(callerRef)
        .digest("hex")
        .slice(0, 32)}`,
      assessment: {
        ...request.assessment,
        contexts,
        contextState,
      },
      policyBinding: request.policyBinding,
      ...(request.evidenceObservations
        ? { evidenceObservations: request.evidenceObservations }
        : {}),
    });
    const stored = await this.repository.record({
      ...(caseKey ? { caseKey } : {}),
      ...(linkedCase ? { caseRevision: linkedCase.revision } : {}),
      callerRef,
      idempotencyKey: request.idempotencyKey,
      requestFingerprint,
      decision: evaluation,
      context,
      ...(request.supersedesDecisionId
        ? { supersedesDecisionId: request.supersedesDecisionId }
        : {}),
    });
    return {
      evaluation: stored.replayed ? stored.evaluation : evaluation,
      stored,
    };
  }

  async history(
    authenticatedCallerRef: unknown,
    subjectRefInput: unknown,
  ): Promise<SyntheticDecisionHistory> {
    const callerRef = z
      .string()
      .regex(/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/)
      .parse(authenticatedCallerRef);
    const subjectRef = syntheticRef.parse(subjectRefInput);
    return this.repository.history({ callerRef, subjectRef });
  }
}
