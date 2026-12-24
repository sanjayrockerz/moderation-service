import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import {
  ServiceIdentityService,
  type ServiceSource,
  type ServiceOperation,
} from "../service-auth/service-identity.js";
import {
  SERVICE_ACCESS_AUDIT,
  type ServiceAccessAudit,
} from "../service-auth/service-access.guard.js";
import { SyntheticCommunityReportIntakeService } from "../cases/application/synthetic-community-report-intake.service.js";
import { LocalSourceWorkflowService } from "./local-source-workflow.service.js";
import { SyntheticTransportReceipts } from "./transport-receipts.service.js";
import { localSourceOperations } from "./source-report.contract.js";
import {
  syntheticConnectorRequestSchema,
  syntheticConnectorResponseSchema,
  type SyntheticConnectorResponse,
} from "./connector-contract.js";

/** Internal synthetic facade only. No live consumer, network client or enforcement port. */
@Injectable()
export class SyntheticConnectorService {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(ServiceIdentityService)
    private readonly identity: ServiceIdentityService,
    @Inject(SERVICE_ACCESS_AUDIT) private readonly audit: ServiceAccessAudit,
    @Inject(SyntheticCommunityReportIntakeService)
    private readonly community: SyntheticCommunityReportIntakeService,
    @Inject(LocalSourceWorkflowService)
    private readonly local: LocalSourceWorkflowService,
    @Inject(SyntheticTransportReceipts)
    private readonly transport: SyntheticTransportReceipts,
  ) {}

  async process(
    input: unknown,
    authorization?: string,
  ): Promise<SyntheticConnectorResponse | null> {
    // Disabled by default, including when a production configuration is mis-set.
    if (
      this.config.get("NODE_ENV") === "production" ||
      !this.config.get<boolean>("SYNTHETIC_WORKFLOW_ENABLED")
    )
      return null;
    const parsed = syntheticConnectorRequestSchema.safeParse(input);
    if (!parsed.success) return null;
    const request = parsed.data;
    const reply = (
      status: SyntheticConnectorResponse["status"],
      caseKey?: string,
    ) =>
      syntheticConnectorResponseSchema.parse({
        contractVersion: "1.0",
        syntheticOnly: true,
        requestRef: request.requestRef,
        status,
        ...(caseKey ? { caseKey } : {}),
      });
    const identity = this.identity.authenticate(authorization);
    if (request.track === "auth-profile") {
      const allowed =
        identity !== null && this.identity.recognizesLocalWorkload(identity);
      try {
        await this.audit.append({
          requestId: randomUUID(),
          serviceRef: identity?.serviceRef ?? null,
          operation: "CHECK_WORKLOAD",
          source: "auth-profile",
          outcome: !identity
            ? "UNAUTHENTICATED"
            : allowed
              ? "ALLOWED"
              : "DENIED",
        });
      } catch {
        return reply("UNAVAILABLE");
      }
      return reply(allowed ? "ACCEPTED" : "REJECTED");
    }
    const source: ServiceSource =
      request.track === "community" ? "community-service" : request.track;
    const operation: ServiceOperation =
      source === "community-service"
        ? "PROCESS_COMMUNITY_REPORT"
        : localSourceOperations[source];
    const allowed =
      identity !== null &&
      this.identity.permits(identity, operation, source) &&
      (request.track !== "realtime" ||
        (/^realtime-[a-z0-9][a-z0-9-]{0,70}$/.test(identity.subject) &&
          request.receipt.instanceRef ===
            "synthetic:transport-instance:" +
              identity.subject.slice("realtime-".length)));
    try {
      await this.audit.append({
        requestId: randomUUID(),
        serviceRef: identity?.serviceRef ?? null,
        operation,
        source,
        outcome: !identity ? "UNAUTHENTICATED" : allowed ? "ALLOWED" : "DENIED",
      });
    } catch {
      return reply("UNAVAILABLE");
    }
    if (!identity || !allowed) return reply("REJECTED");
    try {
      if (request.track === "community") {
        // This handoff supplies no entity revision. Link the report without
        // inventing one or starting a revision-bound decision.
        const result = await this.community.accept(request.report, {
          actorRef: identity.actorRef,
          role: "SYNTHETIC_ADMIN",
        });
        if (result.status === "ACCEPTED" || result.status === "DUPLICATE")
          return reply(result.status, result.caseKey);
        if (
          result.status === "PENDING" ||
          result.status === "UNAVAILABLE" ||
          result.status === "INVALID" ||
          result.status === "TERMINAL_FAILURE"
        )
          return reply(result.status);
        return reply("REJECTED");
      }
      if (request.track === "realtime") {
        const result = await this.transport.receive(request.receipt);
        return reply(
          result.status === "RECORDED"
            ? "RECORDED"
            : result.status === "DUPLICATE"
              ? "DUPLICATE"
              : result.status === "STALE"
                ? "STALE"
                : "REJECTED",
        );
      }
      const result = await this.local.process(
        request.report,
        identity.actorRef,
      );
      const status = result.status;
      if (
        status === "ACCEPTED" ||
        status === "DUPLICATE" ||
        status === "INCOMPLETE_CONTEXT" ||
        status === "PENDING" ||
        status === "STALE" ||
        status === "UNAVAILABLE"
      )
        return reply(status, "caseKey" in result ? result.caseKey : undefined);
      if (status === "INVALID") return reply("INVALID");
      if (status === "TERMINAL_FAILURE") return reply("TERMINAL_FAILURE");
      if (status === "RECONCILIATION_REQUIRED") return reply("PENDING");
      return reply("REJECTED");
    } catch {
      // Delivery may have committed. Reconcile/retry with the original source reference.
      return reply("UNAVAILABLE");
    }
  }
}
