import { randomUUID } from "node:crypto";
import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { syntheticTransportReceiptSchema } from "./transport-receipts.service.js";
import { ServiceIdentityService } from "../service-auth/service-identity.js";
import {
  SERVICE_ACCESS_AUDIT,
  type ServiceAccessAudit,
  type ServiceAuthenticatedRequest,
} from "../service-auth/service-access.guard.js";
import {
  localSourceOperations,
  localSourceSchema,
} from "./source-report.contract.js";

@Injectable()
export class LocalSourceGuard implements CanActivate {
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
    )
      throw new NotFoundException();
    const request = context
      .switchToHttp()
      .getRequest<
        ServiceAuthenticatedRequest & { params: { source?: string } }
      >();
    const source = localSourceSchema.safeParse(request.params.source);
    if (!source.success) throw new NotFoundException();
    const identity = this.identities.authenticate(
      request.header("authorization"),
    );
    const operation = localSourceOperations[source.data];
    const receipt =
      source.data === "realtime"
        ? syntheticTransportReceiptSchema.safeParse(request.body)
        : null;
    const instanceAuthorized =
      source.data !== "realtime" ||
      (identity !== null &&
        /^realtime-[a-z0-9][a-z0-9-]{0,70}$/.test(identity.subject) &&
        receipt?.success === true &&
        receipt.data.instanceRef ===
          "synthetic:transport-instance:" +
            identity.subject.slice("realtime-".length));
    const allowed =
      identity !== null &&
      instanceAuthorized &&
      this.identities.permits(identity, operation, source.data);
    try {
      await this.audit.append({
        requestId: request.correlationId ?? randomUUID(),
        serviceRef: identity?.serviceRef ?? null,
        operation,
        source: source.data,
        outcome: !identity ? "UNAUTHENTICATED" : allowed ? "ALLOWED" : "DENIED",
      });
    } catch {
      throw new ServiceUnavailableException("Access audit unavailable");
    }
    if (!identity) throw new UnauthorizedException("Authentication required");
    if (!allowed) throw new ForbiddenException("Service access denied");
    request.trustedServiceIdentity = identity;
    return true;
  }
}
