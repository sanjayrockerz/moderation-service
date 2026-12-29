import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Param,
  Post,
  Req,
  Res,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
} from "@nestjs/common";
import type { Response } from "express";
import { ConfigService } from "@nestjs/config";
import type { ServiceAuthenticatedRequest } from "../service-auth/service-access.guard.js";
import { ServiceIdentityService } from "../service-auth/service-identity.js";
import { anonymousChatReportSchema } from "./anonymous-chat.contract.js";
import { AnonymousChatService } from "./anonymous-chat.service.js";
import { z } from "zod";
import { constants, sign } from "node:crypto";

@Controller("api/v1/integrations/anonymous-chat/reports")
export class AnonymousChatController {
  constructor(
    @Inject(ConfigService) private readonly config: ConfigService,
    @Inject(ServiceIdentityService)
    private readonly identities: ServiceIdentityService,
    @Inject(AnonymousChatService)
    private readonly service: AnonymousChatService,
  ) {}
  private ensureEnabled() {
    if (
      this.config.get("NODE_ENV") === "production" ||
      !this.config.get<boolean>("ANONYMOUS_CHAT_CONNECTOR_ENABLED")
    )
      throw new NotFoundException();
  }
  private identity(
    request: ServiceAuthenticatedRequest,
    operation:
      | "PROCESS_ANONYMOUS_CHAT_REPORT"
      | "REVIEW_ANONYMOUS_CHAT_CASE"
      | "DECIDE_ANONYMOUS_CHAT_APPEAL" = "PROCESS_ANONYMOUS_CHAT_REPORT",
  ) {
    this.ensureEnabled();
    const identity = this.identities.authenticate(
      request.header("authorization"),
    );
    if (!identity) throw new UnauthorizedException();
    if (!this.identities.permits(identity, operation, "anonymous-chat"))
      throw new ForbiddenException();
    return identity;
  }
  @Post()
  async accept(
    @Body() body: unknown,
    @Req() request: ServiceAuthenticatedRequest,
    @Headers("idempotency-key") idempotencyKey?: string,
  ) {
    const identity = this.identity(request);
    const parsed = anonymousChatReportSchema.safeParse(body);
    if (!parsed.success || idempotencyKey !== parsed.data?.reportId)
      throw new BadRequestException("Invalid v1 report or idempotency key");
    return this.service.accept(parsed.data, identity.serviceRef);
  }
  @Get(":reportId")
  async read(
    @Param("reportId") reportId: string,
    @Req() request: ServiceAuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    const reader = this.identity(request);
    const privateKey = this.config.get<string>("ANON_READBACK_PRIVATE_KEY_PEM");
    if (!privateKey) throw new NotFoundException();
    const authorization = request.header("authorization") ?? "";
    const payload = authorization.split(".")[1];
    if (!payload) throw new UnauthorizedException();
    let jti: string;
    try {
      jti = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).jti;
    } catch {
      throw new UnauthorizedException();
    }
    if (typeof jti !== "string") throw new UnauthorizedException();
    const result = await this.service.read(reportId, reader.serviceRef);
    response.setHeader(
      "x-moderation-signature",
      sign("RSA-SHA256", Buffer.from(jti + "." + JSON.stringify(result)), {
        key: privateKey,
        padding: constants.RSA_PKCS1_PADDING,
      }).toString("base64url"),
    );
    return result;
  }
  @Post(":reportId/findings")
  async finding(
    @Param("reportId") reportId: string,
    @Body() body: unknown,
    @Req() request: ServiceAuthenticatedRequest,
  ) {
    const identity = this.identity(request, "REVIEW_ANONYMOUS_CHAT_CASE");
    const schema = z
      .object({
        outcome: z.enum(["RESPONSIBLE", "NOT_RESPONSIBLE", "INCONCLUSIVE"]),
        policyRef: z.uuid(),
        responsibleParty: z.literal("REPORTED_PARTY").nullable(),
      })
      .strict();
    const parsed = schema.safeParse(body);
    if (
      !parsed.success ||
      (parsed.data.outcome === "RESPONSIBLE") !==
        (parsed.data.responsibleParty === "REPORTED_PARTY")
    )
      throw new BadRequestException("Invalid finding");
    return this.service.find(reportId, {
      ...parsed.data,
      reviewerRef: identity.serviceRef,
    });
  }
  @Post(":reportId/appeal-revisions")
  async appeal(
    @Param("reportId") reportId: string,
    @Body() body: unknown,
    @Req() request: ServiceAuthenticatedRequest,
  ) {
    const identity = this.identity(request, "DECIDE_ANONYMOUS_CHAT_APPEAL");
    const schema = z
      .object({
        appealId: z.uuid(),
        expectedDecisionRevision: z.number().int().nonnegative(),
        correction: z.enum(["UPHOLD", "REVERSE", "MODIFY"]),
        replacementFindingId: z.uuid().optional(),
      })
      .strict();
    const parsed = schema.safeParse(body);
    if (!parsed.success)
      throw new BadRequestException("Invalid appeal revision");
    return this.service.appealRevision(reportId, {
      ...parsed.data,
      reviewerRef: identity.serviceRef,
    });
  }
}
