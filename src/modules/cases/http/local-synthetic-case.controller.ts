import {
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  Inject,
  HttpCode,
  Param,
  Post,
  Req,
  UseFilters,
  UseGuards,
} from "@nestjs/common";
import type { ArgumentsHost } from "@nestjs/common";
import type { Response } from "express";
import { CaseConflictError, CaseNotFoundError } from "../domain/case.js";
import { CaseManagementService } from "../application/case-management.service.js";
import type { RequestWithSyntheticPrincipal } from "./local-synthetic-auth.js";
import { LocalSyntheticCaseAuthGuard } from "./local-synthetic-auth.js";
import { SyntheticCommunityReportIntakeService } from "../application/synthetic-community-report-intake.service.js";

@Catch(CaseConflictError, CaseNotFoundError)
class SyntheticCaseErrorFilter implements ExceptionFilter {
  catch(
    error: CaseConflictError | CaseNotFoundError,
    host: ArgumentsHost,
  ): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof CaseNotFoundError) {
      response.status(404).json({
        statusCode: 404,
        message: "Synthetic case was not found",
      });
      return;
    }
    response.status(409).json({
      statusCode: 409,
      message: "Synthetic case operation conflicts with current state",
    });
  }
}

@Controller("synthetic/cases")
@UseGuards(LocalSyntheticCaseAuthGuard)
@UseFilters(SyntheticCaseErrorFilter)
export class LocalSyntheticCaseController {
  constructor(
    @Inject(CaseManagementService)
    private readonly cases: CaseManagementService,
    @Inject(SyntheticCommunityReportIntakeService)
    private readonly reportIntake: SyntheticCommunityReportIntakeService,
  ) {}

  @Post()
  create(@Body() body: unknown, @Req() request: RequestWithSyntheticPrincipal) {
    return this.cases.create(body, request.syntheticCasePrincipal);
  }

  @Get("community-reports/:eventRef/status")
  communityReportStatus(
    @Param("eventRef") eventRef: string,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.reportIntake.status(eventRef, request.syntheticCasePrincipal!);
  }

  @Post("community-reports/retry-due")
  retryDueCommunityReports(@Req() request: RequestWithSyntheticPrincipal) {
    return this.reportIntake.retryDue(request.syntheticCasePrincipal!);
  }

  @Post("community-reports")
  @HttpCode(200)
  intakeSyntheticCommunityReport(
    @Body() body: unknown,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.reportIntake.accept(body, request.syntheticCasePrincipal!);
  }

  @Get(":caseKey")
  get(
    @Param("caseKey") caseKey: string,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.cases.get(caseKey, request.syntheticCasePrincipal);
  }

  @Post(":caseKey/subjects")
  associateSubject(
    @Param("caseKey") caseKey: string,
    @Body() body: unknown,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.cases.associateSubject(
      caseKey,
      body,
      request.syntheticCasePrincipal,
    );
  }

  @Post(":caseKey/source-references")
  associateSource(
    @Param("caseKey") caseKey: string,
    @Body() body: unknown,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.cases.associateSourceReference(
      caseKey,
      body,
      request.syntheticCasePrincipal,
    );
  }

  @Post(":caseKey/assignee")
  assign(
    @Param("caseKey") caseKey: string,
    @Body() body: unknown,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    const assigneeRef =
      body && typeof body === "object" && "assigneeRef" in body
        ? body.assigneeRef
        : undefined;
    return this.cases.assign(
      caseKey,
      assigneeRef,
      request.syntheticCasePrincipal,
    );
  }

  @Post(":caseKey/evidence-references")
  addEvidenceReference(
    @Param("caseKey") caseKey: string,
    @Body() body: unknown,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.cases.addEvidenceReference(
      caseKey,
      body,
      request.syntheticCasePrincipal,
    );
  }

  @Post(":caseKey/close")
  close(
    @Param("caseKey") caseKey: string,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.cases.close(caseKey, request.syntheticCasePrincipal);
  }

  @Post(":caseKey/reopen")
  reopen(
    @Param("caseKey") caseKey: string,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.cases.reopen(caseKey, request.syntheticCasePrincipal);
  }

  @Post(":caseKey/relations")
  relate(
    @Param("caseKey") caseKey: string,
    @Body() body: unknown,
    @Req() request: RequestWithSyntheticPrincipal,
  ) {
    return this.cases.relate(caseKey, body, request.syntheticCasePrincipal);
  }
}
