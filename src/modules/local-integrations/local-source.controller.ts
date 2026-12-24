import {
  BadRequestException,
  Body,
  Controller,
  Inject,
  Post,
  Req,
  ServiceUnavailableException,
  UseGuards,
} from "@nestjs/common";
import type { ServiceAuthenticatedRequest } from "../service-auth/service-access.guard.js";
import { LocalSourceGuard } from "./local-source.guard.js";
import { LocalSourceWorkflowService } from "./local-source-workflow.service.js";
import { localReportSchema } from "./source-report.contract.js";

@Controller("internal/synthetic/source-reports/:source")
@UseGuards(LocalSourceGuard)
export class LocalSourceController {
  constructor(
    @Inject(LocalSourceWorkflowService)
    private readonly workflow: LocalSourceWorkflowService,
  ) {}
  private validate(
    body: unknown,
    request: ServiceAuthenticatedRequest & { params: { source?: string } },
  ) {
    const parsed = localReportSchema.safeParse(body);
    if (!parsed.success || parsed.data.source !== request.params.source)
      throw new BadRequestException("Invalid synthetic source report");
    if (!request.trustedServiceIdentity)
      throw new ServiceUnavailableException("Service identity unavailable");
    return parsed.data;
  }
  @Post("process")
  async process(
    @Body() body: unknown,
    @Req()
    request: ServiceAuthenticatedRequest & { params: { source?: string } },
  ) {
    const report = this.validate(body, request);
    try {
      return await this.workflow.process(
        report,
        request.trustedServiceIdentity!.actorRef,
      );
    } catch {
      throw new ServiceUnavailableException("Synthetic workflow unavailable");
    }
  }
  @Post("status")
  async status(
    @Body() body: unknown,
    @Req()
    request: ServiceAuthenticatedRequest & { params: { source?: string } },
  ) {
    const report = this.validate(body, request);
    try {
      return await this.workflow.status(
        report,
        request.trustedServiceIdentity!.actorRef,
      );
    } catch {
      throw new ServiceUnavailableException("Synthetic status unavailable");
    }
  }
}
