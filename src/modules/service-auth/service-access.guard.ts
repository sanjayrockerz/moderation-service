import { randomUUID } from "node:crypto";
import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { CorrelatedRequest } from "../../common/request-logging.middleware.js";
import { PrismaService } from "../../infrastructure/database/prisma.service.js";
import {
  ServiceIdentityService,
  type TrustedServiceIdentity,
} from "./service-identity.js";

export const SERVICE_ACCESS_AUDIT = Symbol("SERVICE_ACCESS_AUDIT");
export interface ServiceAccessEvent {
  requestId: string;
  serviceRef: string | null;
  operation:
    import("./service-identity.js").ServiceOperation | "CHECK_WORKLOAD";
  source: import("./service-identity.js").ServiceSource | "auth-profile";
  outcome: "UNAUTHENTICATED" | "DENIED" | "ALLOWED";
}
export interface ServiceAccessAudit {
  append(event: ServiceAccessEvent): Promise<void>;
}
@Injectable()
export class ServiceAccessAuditRepository implements ServiceAccessAudit {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}
  async append(event: ServiceAccessEvent): Promise<void> {
    await this.prisma.serviceAccessAudit.create({ data: event });
  }
}
export type ServiceAuthenticatedRequest = CorrelatedRequest & {
  trustedServiceIdentity?: TrustedServiceIdentity;
};

/** This guard is scoped to the synthetic workflow route, never a general admin grant. */
@Injectable()
export class ServiceAccessGuard implements CanActivate {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(ServiceIdentityService)
    private readonly identities: ServiceIdentityService,
    @Inject(SERVICE_ACCESS_AUDIT) private readonly audit: ServiceAccessAudit,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (
      this.config.get("NODE_ENV") === "production" ||
      !this.config.get<boolean>("SYNTHETIC_WORKFLOW_ENABLED")
    ) {
      throw new NotFoundException();
    }
    const request = context
      .switchToHttp()
      .getRequest<ServiceAuthenticatedRequest>();
    const identity = this.identities.authenticate(
      request.header("authorization"),
    );
    const allowed =
      identity !== null &&
      this.identities.permits(
        identity,
        "PROCESS_COMMUNITY_REPORT",
        "community-service",
      );
    try {
      await this.audit.append({
        requestId: request.correlationId ?? randomUUID(),
        serviceRef: identity?.serviceRef ?? null,
        operation: "PROCESS_COMMUNITY_REPORT",
        source: "community-service",
        outcome: !identity ? "UNAUTHENTICATED" : allowed ? "ALLOWED" : "DENIED",
      });
    } catch {
      throw new ServiceUnavailableException("Service access audit unavailable");
    }
    if (!identity) throw new UnauthorizedException("Authentication required");
    if (!allowed) throw new ForbiddenException("Service access denied");
    request.trustedServiceIdentity = identity;
    return true;
  }
}
