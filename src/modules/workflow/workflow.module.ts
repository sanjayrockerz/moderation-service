import { Module } from "@nestjs/common";
import { CasesModule } from "../cases/cases.module.js";
import { DecisioningModule } from "../decisioning/decisioning.module.js";
import { SyntheticCommunityDecisionWorkflowService } from "./synthetic-community-decision-workflow.service.js";
import { ServiceAuthModule } from "../service-auth/service-auth.module.js";
import { SyntheticCommunityWorkflowController } from "./synthetic-community-workflow.controller.js";

@Module({
  imports: [CasesModule, DecisioningModule, ServiceAuthModule],
  controllers: [SyntheticCommunityWorkflowController],
  providers: [SyntheticCommunityDecisionWorkflowService],
  exports: [SyntheticCommunityDecisionWorkflowService],
})
export class WorkflowModule {}
