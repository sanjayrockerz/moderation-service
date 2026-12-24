import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  HttpCode,
  Inject,
  Post,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import type { ServiceAuthenticatedRequest } from "../service-auth/service-access.guard.js";
import { ServiceAccessGuard } from "../service-auth/service-access.guard.js";
import {
  DecisionIdempotencyConflictError,
  DecisionIdentityConflictError,
  DecisionRevisionConflictError,
} from "../decisioning/application/decision.repository.js";
import { CaseConflictError } from "../cases/domain/case.js";
import {
  SyntheticCommunityDecisionWorkflowService,
  syntheticCommunityWorkflowRequestSchema,
} from "./synthetic-community-decision-workflow.service.js";

@Controller("internal/synthetic/community-reports")
@UseGuards(ServiceAccessGuard)
export class SyntheticCommunityWorkflowController {
  constructor(
    @Inject(SyntheticCommunityDecisionWorkflowService)
    private readonly workflow: SyntheticCommunityDecisionWorkflowService,
  ) {}

  @Post("process")
  @HttpCode(200)
  async process(
    @Body() body: unknown,
    @Req() request: ServiceAuthenticatedRequest,
  ) {
    const parsed = syntheticCommunityWorkflowRequestSchema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException("Invalid synthetic workflow request");
    const identity = request.trustedServiceIdentity;
    if (!identity)
      throw new ServiceUnavailableException("Service identity unavailable");
    try {
      const result = await this.workflow.execute(
        parsed.data,
        {
          actorRef: identity.actorRef,
          role: "SYNTHETIC_ADMIN",
        },
        identity.actorRef,
      );
      if (result.status !== "PROCESSED") return result;
      return {
        status: result.status,
        intakeStatus: result.intakeStatus,
        caseKey: result.case.caseKey,
        caseRevision: result.case.revision,
        decisionId: result.stored.decision.decisionId,
        outcome: result.decision.outcome,
        replayed: result.stored.replayed,
        syntheticOnly: true,
      };
    } catch (error) {
      if (
        error instanceof DecisionIdempotencyConflictError ||
        error instanceof DecisionIdentityConflictError ||
        error instanceof DecisionRevisionConflictError ||
        error instanceof CaseConflictError
      ) {
        throw new ConflictException(
          "Synthetic workflow conflicts with recorded state",
        );
      }
      if (error instanceof ForbiddenException) {
        throw new ForbiddenException("Synthetic workflow access denied");
      }
      throw new ServiceUnavailableException("Synthetic workflow unavailable");
    }
  }
}
