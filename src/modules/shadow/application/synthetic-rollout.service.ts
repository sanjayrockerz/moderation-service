import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaSyntheticRolloutRepository } from "../infrastructure/prisma-synthetic-rollout.repository.js";
import { syntheticRolloutRequestSchema } from "../domain/synthetic-rollout.js";

/** Internal local rehearsal only. There is deliberately no HTTP or dispatch interface. */
@Injectable()
export class SyntheticRolloutService {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(PrismaSyntheticRolloutRepository)
    private readonly repository: PrismaSyntheticRolloutRepository,
  ) {}

  async execute(input: unknown) {
    if (
      this.config.get("NODE_ENV") === "production" ||
      this.config.get<boolean>("SYNTHETIC_WORKFLOW_ENABLED") !== true
    ) {
      throw new Error("Synthetic rollout rehearsal is disabled");
    }
    return this.repository.execute(syntheticRolloutRequestSchema.parse(input));
  }
}
