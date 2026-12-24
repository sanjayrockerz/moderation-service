import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { z } from "zod";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import { syntheticDecisionResultSchema } from "../../decisioning/domain/contracts.js";
import {
  simulateSyntheticShadow,
  syntheticShadowActionSchema,
  type SyntheticShadowResult,
} from "../domain/shadow-simulation.js";

const requestSchema = z
  .object({
    decisionId: z.string().regex(/^synthetic:decision:[a-z0-9:._/-]{1,100}$/),
    proposedAction: syntheticShadowActionSchema,
  })
  .strict();

/** Records a local proposal from a stored decision. No enforcement dependency exists. */
@Injectable()
export class SyntheticShadowService {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async record(input: unknown): Promise<SyntheticShadowResult> {
    if (
      this.config.get("NODE_ENV") === "production" ||
      this.config.get<boolean>("SYNTHETIC_WORKFLOW_ENABLED") !== true
    ) {
      throw new Error("Synthetic shadow recording is disabled");
    }
    const request = requestSchema.parse(input);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${request.decisionId}, 1))`;
      const row = await tx.syntheticDecisionRecord.findUnique({
        where: { decisionId: request.decisionId },
      });
      if (!row || !row.syntheticOnly)
        throw new Error("Synthetic decision unavailable");
      const decision = syntheticDecisionResultSchema.parse(row.evaluation);
      if (
        decision.decisionId !== row.decisionId ||
        decision.subject.localId !== row.subjectRef ||
        decision.subject.revision !== row.subjectRevision ||
        decision.policyBinding.policyId !== row.policyId ||
        decision.policyBinding.version !== row.policyVersion
      ) {
        throw new Error("Synthetic decision provenance mismatch");
      }
      const result = simulateSyntheticShadow({
        decision,
        proposedAction: request.proposedAction,
      });
      const prior = await tx.syntheticShadowProposal.findUnique({
        where: { decisionId: row.decisionId },
      });
      if (prior) {
        if (prior.simulationId !== result.simulationId)
          throw new Error("Synthetic shadow proposal conflict");
        return result;
      }
      await tx.syntheticShadowProposal.create({
        data: {
          simulationId: result.simulationId,
          decisionId: result.decisionId,
          subjectRef: result.subjectRef,
          sourceRevision: result.sourceRevision,
          policyId: result.policyId,
          policyVersion: result.policyVersion,
          proposedAction: result.proposedAction,
          explanationRef: result.explanationRef,
        },
      });
      return result;
    });
  }
}
