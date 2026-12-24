import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { ContextModule } from "../context/context.module.js";
import {
  EmptySyntheticPolicyFixtureSource,
  SYNTHETIC_ASSESSMENT_PROVIDER,
  SYNTHETIC_ASSESSMENT_TIMEOUT_MS,
  SYNTHETIC_POLICY_FIXTURE_SOURCE,
  SyntheticDecisionPipeline,
  UnavailableAssessmentProvider,
} from "./application/decision-pipeline.js";
import { SYNTHETIC_DECISION_REPOSITORY } from "./application/decision.repository.js";
import { SyntheticDecisionWorkflowService } from "./application/synthetic-decision-workflow.service.js";
import { PrismaSyntheticDecisionRepository } from "./infrastructure/prisma-synthetic-decision.repository.js";
import { TestOnlyDeterministicAssessmentProvider } from "./infrastructure/test-only-deterministic-assessment.provider.js";
import { LocalSyntheticPolicyFixtureSource } from "./infrastructure/local-synthetic-policy-fixture.js";
import { PrismaSyntheticPolicyFixtureSource } from "./infrastructure/prisma-synthetic-policy-fixture-source.js";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";

@Module({
  imports: [ConfigModule, ContextModule],
  providers: [
    SyntheticDecisionPipeline,
    SyntheticDecisionWorkflowService,
    { provide: SYNTHETIC_ASSESSMENT_TIMEOUT_MS, useValue: 1_000 },
    {
      provide: SYNTHETIC_DECISION_REPOSITORY,
      useClass: PrismaSyntheticDecisionRepository,
    },
    UnavailableAssessmentProvider,
    EmptySyntheticPolicyFixtureSource,
    {
      provide: SYNTHETIC_ASSESSMENT_PROVIDER,
      useFactory: (config: ConfigService) =>
        config.get("NODE_ENV") !== "production" &&
        config.get<boolean>("SYNTHETIC_WORKFLOW_ENABLED")
          ? new TestOnlyDeterministicAssessmentProvider()
          : new UnavailableAssessmentProvider(),
      inject: [ConfigService],
    },
    {
      provide: SYNTHETIC_POLICY_FIXTURE_SOURCE,
      useFactory: (config: ConfigService, prisma: PrismaService) =>
        config.get("NODE_ENV") !== "production" &&
        config.get<boolean>("SYNTHETIC_WORKFLOW_ENABLED")
          ? config.get<boolean>("SYNTHETIC_POLICY_ADMIN_ENABLED")
            ? new PrismaSyntheticPolicyFixtureSource(
                prisma,
                () => config.get<boolean>("POLICY_ACTIVATION_ENABLED") === true,
              )
            : new LocalSyntheticPolicyFixtureSource()
          : new EmptySyntheticPolicyFixtureSource(),
      inject: [ConfigService, PrismaService],
    },
  ],
  exports: [SyntheticDecisionPipeline, SyntheticDecisionWorkflowService],
})
export class DecisioningModule {}
