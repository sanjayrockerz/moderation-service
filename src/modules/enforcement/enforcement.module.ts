import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import {
  DenyAllEnforcementAuthorization,
  ENFORCEMENT_AUTHORIZATION,
  ENFORCEMENT_EXECUTION_GATE,
  ENFORCEMENT_REPOSITORY,
  SYNTHETIC_ADAPTER_REGISTRY,
  ScriptedSyntheticDomainAdapter,
  SyntheticAdapterRegistry,
} from "./application/enforcement-ports.js";
import { EnforcementService } from "./application/enforcement.service.js";
import { PrismaEnforcementRepository } from "./infrastructure/prisma-enforcement.repository.js";

@Module({
  providers: [
    EnforcementService,
    DenyAllEnforcementAuthorization,
    {
      provide: ENFORCEMENT_AUTHORIZATION,
      useExisting: DenyAllEnforcementAuthorization,
    },
    {
      provide: ENFORCEMENT_REPOSITORY,
      useFactory: (prisma: PrismaService) =>
        new PrismaEnforcementRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: ENFORCEMENT_EXECUTION_GATE,
      useFactory: (config: ConfigService) => ({
        isEnabled: () =>
          config.get<boolean>("SYNTHETIC_ENFORCEMENT_ENABLED", false) ===
            true && config.get<string>("NODE_ENV") !== "production",
      }),
      inject: [ConfigService],
    },
    {
      provide: SYNTHETIC_ADAPTER_REGISTRY,
      useFactory: () =>
        new SyntheticAdapterRegistry([
          new ScriptedSyntheticDomainAdapter("CHAT_TEST", "chat-review"),
          new ScriptedSyntheticDomainAdapter(
            "COMMUNITY_TEST",
            "community-review",
          ),
        ]),
    },
  ],
  exports: [EnforcementService],
})
export class EnforcementModule {}
