import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ServiceIdentityModule } from "../service-auth/service-identity.module.js";
import { ConfigModule } from "@nestjs/config";
import { ServiceIdentityService } from "../service-auth/service-identity.js";
import {
  LocalSyntheticContextAuthorization,
  LocalSyntheticReferenceSource,
} from "./infrastructure/local-synthetic-context.js";
import {
  DenyAllSyntheticContextAuthorization,
  SYNTHETIC_CONTEXT_AUTHORIZATION,
  SYNTHETIC_CONTEXT_SOURCE,
  SyntheticContextAccess,
  UnavailableSyntheticContextSource,
} from "./application/synthetic-context-access.js";

@Module({
  imports: [ConfigModule, ServiceIdentityModule],
  providers: [
    SyntheticContextAccess,
    DenyAllSyntheticContextAuthorization,
    UnavailableSyntheticContextSource,
    {
      provide: SYNTHETIC_CONTEXT_AUTHORIZATION,
      useFactory: (
        config: ConfigService,
        identities: ServiceIdentityService,
      ) =>
        config.get("NODE_ENV") !== "production" &&
        config.get<boolean>("SYNTHETIC_WORKFLOW_ENABLED")
          ? new LocalSyntheticContextAuthorization(identities)
          : new DenyAllSyntheticContextAuthorization(),
      inject: [ConfigService, ServiceIdentityService],
    },
    {
      provide: SYNTHETIC_CONTEXT_SOURCE,
      useFactory: (config: ConfigService) =>
        config.get("NODE_ENV") !== "production" &&
        config.get<boolean>("SYNTHETIC_WORKFLOW_ENABLED")
          ? new LocalSyntheticReferenceSource()
          : new UnavailableSyntheticContextSource(),
      inject: [ConfigService],
    },
  ],
  exports: [SyntheticContextAccess],
})
export class ContextModule {}
