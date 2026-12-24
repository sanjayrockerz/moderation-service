import { Module } from "@nestjs/common";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import { SYNTHETIC_APPEAL_REPOSITORY } from "./application/synthetic-appeal.repository.js";
import { SyntheticAppealManagementService } from "./application/synthetic-appeal-management.service.js";
import { PrismaSyntheticAppealRepository } from "./infrastructure/prisma-synthetic-appeal.repository.js";

@Module({
  providers: [
    SyntheticAppealManagementService,
    {
      provide: SYNTHETIC_APPEAL_REPOSITORY,
      useFactory: (prisma: PrismaService) =>
        new PrismaSyntheticAppealRepository(prisma),
      inject: [PrismaService],
    },
  ],
  exports: [SyntheticAppealManagementService],
})
export class AppealsModule {}
