import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import { CasesModule } from "../cases/cases.module.js";
import {
  POLICY_ACTIVATION_GATE,
  POLICY_AUTHORIZATION,
  POLICY_REPOSITORY,
  UnconfiguredPolicyAuthorization,
  LocalSyntheticPolicyAuthorization,
} from "./application/policy-authorization.port.js";
import { PolicyManagementService } from "./application/policy-management.service.js";
import { PrismaPolicyRepository } from "./infrastructure/prisma-policy.repository.js";
import { SyntheticPolicyAdminController } from "./http/synthetic-policy-admin.controller.js";

@Module({
  imports: [CasesModule],
  controllers: [SyntheticPolicyAdminController],
  providers: [
    PolicyManagementService,
    UnconfiguredPolicyAuthorization,
    LocalSyntheticPolicyAuthorization,
    {
      provide: POLICY_AUTHORIZATION,
      useExisting: LocalSyntheticPolicyAuthorization,
    },
    {
      provide: POLICY_ACTIVATION_GATE,
      useFactory: (config: ConfigService) => ({
        isEnabled: () =>
          config.get("NODE_ENV") !== "production" &&
          config.getOrThrow<boolean>("SYNTHETIC_POLICY_ADMIN_ENABLED") &&
          config.getOrThrow<boolean>("POLICY_ACTIVATION_ENABLED"),
      }),
      inject: [ConfigService],
    },
    {
      provide: POLICY_REPOSITORY,
      useFactory: (prisma: PrismaService) => new PrismaPolicyRepository(prisma),
      inject: [PrismaService],
    },
  ],
  exports: [PolicyManagementService],
})
export class PolicyModule {}
