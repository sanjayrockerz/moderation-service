import { Module } from "@nestjs/common";
import { CasesModule } from "../cases/cases.module.js";
import { ServiceAuthModule } from "../service-auth/service-auth.module.js";
import { LocalIntegrationsModule } from "./local-integrations.module.js";
import { SyntheticConnectorService } from "./synthetic-connector.service.js";

@Module({
  imports: [CasesModule, ServiceAuthModule, LocalIntegrationsModule],
  providers: [SyntheticConnectorService],
  exports: [SyntheticConnectorService],
})
export class SyntheticConnectorsModule {}
