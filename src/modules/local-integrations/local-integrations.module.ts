import { Module } from "@nestjs/common";
import { CasesModule } from "../cases/cases.module.js";
import { DecisioningModule } from "../decisioning/decisioning.module.js";
import { ServiceAuthModule } from "../service-auth/service-auth.module.js";
import { LocalSourceGuard } from "./local-source.guard.js";
import { LocalSourceController } from "./local-source.controller.js";
import { LocalSourceInboxRepository } from "./local-source-inbox.repository.js";
import { LocalSourceWorkflowService } from "./local-source-workflow.service.js";
import { SyntheticTransportReceipts } from "./transport-receipts.service.js";
import { SyntheticTransportReceiptsController } from "./transport-receipts.controller.js";

@Module({
  imports: [CasesModule, DecisioningModule, ServiceAuthModule],
  controllers: [LocalSourceController, SyntheticTransportReceiptsController],
  providers: [
    LocalSourceGuard,
    LocalSourceInboxRepository,
    LocalSourceWorkflowService,
    SyntheticTransportReceipts,
  ],
  exports: [LocalSourceWorkflowService, SyntheticTransportReceipts],
})
export class LocalIntegrationsModule {}
