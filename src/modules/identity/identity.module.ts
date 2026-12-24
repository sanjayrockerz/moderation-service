import { Module } from "@nestjs/common";
import {
  DenyAllIdentityResolutionAuthorization,
  IDENTITY_ACCESS_AUDIT,
  IDENTITY_RESOLUTION_AUTHORIZATION,
  IDENTITY_RESOLVER,
  IdentityResolutionService,
  UnavailableIdentityAccessAudit,
  UnavailableIdentityResolver,
} from "./application/identity-resolution.js";

@Module({
  providers: [
    IdentityResolutionService,
    DenyAllIdentityResolutionAuthorization,
    UnavailableIdentityResolver,
    UnavailableIdentityAccessAudit,
    {
      provide: IDENTITY_RESOLUTION_AUTHORIZATION,
      useExisting: DenyAllIdentityResolutionAuthorization,
    },
    { provide: IDENTITY_RESOLVER, useExisting: UnavailableIdentityResolver },
    {
      provide: IDENTITY_ACCESS_AUDIT,
      useExisting: UnavailableIdentityAccessAudit,
    },
  ],
  exports: [IdentityResolutionService],
})
export class IdentityModule {}
