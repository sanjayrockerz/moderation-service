import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import {
  CASE_AUTHORIZATION,
  CASE_FOUNDATION_GATE,
  CASE_REPOSITORY,
  LocalSyntheticCaseAuthorization,
} from "./application/case-authorization.port.js";
import { CaseManagementService } from "./application/case-management.service.js";
import { SyntheticCommunityReportIntakeService } from "./application/synthetic-community-report-intake.service.js";
import { PrismaCaseRepository } from "./infrastructure/prisma-case.repository.js";
import { COMMUNITY_REPORT_INBOX } from "./application/community-report-inbox.port.js";
import { PrismaCommunityReportInboxRepository } from "./infrastructure/prisma-community-report-inbox.repository.js";
import {
  EnvironmentLocalCaseAuthenticator,
  LOCAL_CASE_AUTHENTICATOR,
  LocalSyntheticCaseAuthGuard,
} from "./http/local-synthetic-auth.js";
import { LocalSyntheticCaseController } from "./http/local-synthetic-case.controller.js";

@Module({
  controllers: [LocalSyntheticCaseController],
  providers: [
    CaseManagementService,
    SyntheticCommunityReportIntakeService,
    LocalSyntheticCaseAuthorization,
    EnvironmentLocalCaseAuthenticator,
    LocalSyntheticCaseAuthGuard,
    {
      provide: CASE_AUTHORIZATION,
      useExisting: LocalSyntheticCaseAuthorization,
    },
    {
      provide: LOCAL_CASE_AUTHENTICATOR,
      useExisting: EnvironmentLocalCaseAuthenticator,
    },
    {
      provide: CASE_FOUNDATION_GATE,
      useFactory: (config: ConfigService) => {
        const isProduction =
          config.getOrThrow<string>("NODE_ENV") === "production";
        return {
          isEnabled: () =>
            !isProduction &&
            !config.getOrThrow<boolean>("SYNTHETIC_RETENTION_ENABLED") &&
            !config.getOrThrow<boolean>("SYNTHETIC_LEGAL_HOLD_ENABLED") &&
            config.getOrThrow<boolean>("SYNTHETIC_CASES_ENABLED"),
          canRecordSyntheticAudit: () => !isProduction,
        };
      },
      inject: [ConfigService],
    },
    {
      provide: COMMUNITY_REPORT_INBOX,
      useFactory: (prisma: PrismaService) =>
        new PrismaCommunityReportInboxRepository(prisma),
      inject: [PrismaService],
    },
    {
      provide: CASE_REPOSITORY,
      useFactory: (prisma: PrismaService) => new PrismaCaseRepository(prisma),
      inject: [PrismaService],
    },
  ],
  exports: [
    CaseManagementService,
    SyntheticCommunityReportIntakeService,
    LocalSyntheticCaseAuthGuard,
    LOCAL_CASE_AUTHENTICATOR,
    CASE_FOUNDATION_GATE,
    CASE_REPOSITORY,
  ],
})
export class CasesModule {}
