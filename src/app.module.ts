import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { validateEnvironment } from "./config/environment.js";
import { DatabaseModule } from "./infrastructure/database/database.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { PolicyModule } from "./modules/policy/policy.module.js";
import { CasesModule } from "./modules/cases/cases.module.js";
import { EnforcementModule } from "./modules/enforcement/enforcement.module.js";
import { DecisioningModule } from "./modules/decisioning/decisioning.module.js";
import { AppealsModule } from "./modules/appeals/appeals.module.js";
import { WorkflowModule } from "./modules/workflow/workflow.module.js";
import { IdentityModule } from "./modules/identity/identity.module.js";
import { LocalIntegrationsModule } from "./modules/local-integrations/local-integrations.module.js";
import { ShadowModule } from "./modules/shadow/shadow.module.js";
import { SyntheticConnectorsModule } from "./modules/local-integrations/synthetic-connectors.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    DatabaseModule,
    HealthModule,
    PolicyModule,
    CasesModule,
    EnforcementModule,
    DecisioningModule,
    AppealsModule,
    WorkflowModule,
    IdentityModule,
    LocalIntegrationsModule,
    ShadowModule,
    SyntheticConnectorsModule,
  ],
})
export class AppModule {}
