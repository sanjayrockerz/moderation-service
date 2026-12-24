import { Module } from "@nestjs/common";
import { ServiceIdentityModule } from "./service-identity.module.js";
import {
  ServiceAccessGuard,
  ServiceAccessAuditRepository,
  SERVICE_ACCESS_AUDIT,
} from "./service-access.guard.js";

@Module({
  imports: [ServiceIdentityModule],
  providers: [
    ServiceAccessGuard,
    { provide: SERVICE_ACCESS_AUDIT, useClass: ServiceAccessAuditRepository },
  ],
  exports: [ServiceIdentityModule, ServiceAccessGuard, SERVICE_ACCESS_AUDIT],
})
export class ServiceAuthModule {}
