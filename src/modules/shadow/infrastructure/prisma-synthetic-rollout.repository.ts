import { Inject, Injectable } from "@nestjs/common";
import { PrismaService } from "../../../infrastructure/database/prisma.service.js";
import {
  initialSyntheticRollout,
  syntheticRolloutFingerprint,
  SyntheticRolloutError,
  transitionSyntheticRollout,
  type SyntheticRolloutRequest,
  type SyntheticRolloutState,
} from "../domain/synthetic-rollout.js";

@Injectable()
export class PrismaSyntheticRolloutRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async execute(
    request: SyntheticRolloutRequest,
  ): Promise<SyntheticRolloutState> {
    const fingerprint = syntheticRolloutFingerprint(request);
    return this.prisma.$transaction(async (tx) => {
      // Serialize a rehearsal, including its first creation, across processes.
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${request.rehearsalRef}, 0))`;
      const prior = await tx.syntheticRolloutEvent.findUnique({
        where: {
          rehearsalRef_requestRef: {
            rehearsalRef: request.rehearsalRef,
            requestRef: request.requestRef,
          },
        },
      });
      if (prior) {
        if (prior.fingerprint !== fingerprint)
          throw new SyntheticRolloutError("CONFLICT");
        return {
          phase: prior.phase as SyntheticRolloutState["phase"],
          revision: prior.revision,
          generation: prior.generation,
          observations: prior.observations,
          mismatches: prior.mismatches,
        };
      }
      const current = await tx.syntheticRolloutRehearsal.findUnique({
        where: { ref: request.rehearsalRef },
      });
      const state: SyntheticRolloutState = current
        ? {
            phase: current.phase as SyntheticRolloutState["phase"],
            revision: current.revision,
            generation: current.generation,
            observations: current.observations,
            mismatches: current.mismatches,
          }
        : initialSyntheticRollout();
      const next = transitionSyntheticRollout(state, request);
      await tx.syntheticRolloutRehearsal.upsert({
        where: { ref: request.rehearsalRef },
        create: { ref: request.rehearsalRef, ...next },
        update: next,
      });
      await tx.syntheticRolloutEvent.create({
        data: {
          rehearsalRef: request.rehearsalRef,
          requestRef: request.requestRef,
          fingerprint,
          action: request.action,
          legacyOutcome: request.action === "OBSERVE" ? request.legacy : null,
          candidateOutcome:
            request.action === "OBSERVE" ? request.candidate : null,
          ...next,
        },
      });
      return next;
    });
  }
}
