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
import { AnonymousChatController } from "./anonymous-chat.controller.js";
import { AnonymousChatService } from "./anonymous-chat.service.js";

@Module({
  imports: [CasesModule, DecisioningModule, ServiceAuthModule],
  controllers: [
    LocalSourceController,
    SyntheticTransportReceiptsController,
    AnonymousChatController,
  ],
  providers: [
    LocalSourceGuard,
    LocalSourceInboxRepository,
    LocalSourceWorkflowService,
    SyntheticTransportReceipts,
    AnonymousChatService,
  ],
  exports: [LocalSourceWorkflowService, SyntheticTransportReceipts],
})
export class LocalIntegrationsModule {}
