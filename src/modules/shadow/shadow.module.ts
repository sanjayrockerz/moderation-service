import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { SyntheticRolloutService } from "./application/synthetic-rollout.service.js";
import { PrismaSyntheticRolloutRepository } from "./infrastructure/prisma-synthetic-rollout.repository.js";
import { SyntheticShadowService } from "./application/synthetic-shadow.service.js";

@Module({
  imports: [ConfigModule],
  providers: [
    SyntheticRolloutService,
    PrismaSyntheticRolloutRepository,
    SyntheticShadowService,
  ],
  exports: [SyntheticRolloutService, SyntheticShadowService],
})
export class ShadowModule {}
