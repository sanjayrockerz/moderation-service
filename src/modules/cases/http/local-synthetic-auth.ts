import { timingSafeEqual } from "node:crypto";
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { Request } from "express";
import type {
  SyntheticCasePrincipal,
  SyntheticCaseRole,
} from "../application/case-authorization.port.js";
import {
  CASE_FOUNDATION_GATE,
  CASE_REPOSITORY,
} from "../application/case-authorization.port.js";
import type { SyntheticCaseFoundationGate } from "../application/case-authorization.port.js";
import type {
  CaseAction,
  CaseRepository,
} from "../application/case.repository.js";
import { syntheticCaseKeySchema } from "../domain/case.js";
import { Inject } from "@nestjs/common";

export const LOCAL_CASE_AUTHENTICATOR = Symbol("LOCAL_CASE_AUTHENTICATOR");

export interface LocalCaseAuthenticator {
  authenticate(header: string | undefined): SyntheticCasePrincipal | null;
}

function constantTimeMatch(candidate: string, expected: string): boolean {
  const candidateBytes = Buffer.from(candidate);
  const expectedBytes = Buffer.from(expected);
  return (
    candidateBytes.length === expectedBytes.length &&
    timingSafeEqual(candidateBytes, expectedBytes)
  );
}

@Injectable()
export class EnvironmentLocalCaseAuthenticator implements LocalCaseAuthenticator {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  authenticate(header: string | undefined): SyntheticCasePrincipal | null {
    const match = /^Bearer ([\x21-\x7e]{32,256})$/.exec(header ?? "");
    if (!match) return null;
    const token = match[1]!;
    const candidates: ReadonlyArray<{
      key:
        | "LOCAL_SYNTHETIC_ADMIN_TOKEN"
        | "LOCAL_SYNTHETIC_REVIEWER_TOKEN"
        | "LOCAL_SYNTHETIC_OBSERVER_TOKEN";
      role: SyntheticCaseRole;
      actorRef: string;
    }> = [
      {
        key: "LOCAL_SYNTHETIC_ADMIN_TOKEN",
        role: "SYNTHETIC_ADMIN",
        actorRef: "synthetic:local-admin",
      },
      {
        key: "LOCAL_SYNTHETIC_REVIEWER_TOKEN",
        role: "SYNTHETIC_REVIEWER",
        actorRef: "synthetic:local-reviewer",
      },
      {
        key: "LOCAL_SYNTHETIC_OBSERVER_TOKEN",
        role: "SYNTHETIC_OBSERVER",
        actorRef: "synthetic:local-observer",
      },
    ];
    for (const candidate of candidates) {
      const expected = this.config.get<string>(candidate.key);
      if (expected && constantTimeMatch(token, expected)) {
        return { actorRef: candidate.actorRef, role: candidate.role };
      }
    }
    return null;
  }
}

export type RequestWithSyntheticPrincipal = Request & {
  syntheticCasePrincipal?: SyntheticCasePrincipal;
};

@Injectable()
export class LocalSyntheticCaseAuthGuard implements CanActivate {
  constructor(
    @Inject(LOCAL_CASE_AUTHENTICATOR)
    private readonly authenticator: LocalCaseAuthenticator,
    @Inject(CASE_FOUNDATION_GATE)
    private readonly gate: SyntheticCaseFoundationGate,
    @Inject(CASE_REPOSITORY)
    private readonly repository: CaseRepository,
    @Inject(ConfigService) private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (
      this.config.getOrThrow<string>("NODE_ENV") === "production" ||
      !this.gate.isEnabled()
    ) {
      throw new UnauthorizedException("Synthetic case interface is disabled");
    }
    const request = context
      .switchToHttp()
      .getRequest<RequestWithSyntheticPrincipal>();
    const principal = this.authenticator.authenticate(
      request.header("authorization"),
    );
    if (!principal) {
      const params = request.params as Record<string, string | undefined>;
      const bodyCaseKey =
        request.body &&
        typeof request.body === "object" &&
        "caseKey" in request.body
          ? request.body.caseKey
          : undefined;
      const caseKey = syntheticCaseKeySchema.safeParse(
        params.caseKey ?? bodyCaseKey,
      );
      const action = this.actionFor(request.method, request.path);
      if (caseKey.success && action) {
        try {
          // Anonymous/invalid-token denials are recorded without caller data.
          await this.repository.recordAuthorizationDenial(caseKey.data, action);
        } catch {
          throw new ServiceUnavailableException(
            "Access denial could not be audited",
          );
        }
      }
      throw new UnauthorizedException("Authentication required");
    }
    request.syntheticCasePrincipal = principal;
    return true;
  }

  private actionFor(method: string, path: string): CaseAction | undefined {
    if (method === "POST" && path === "/synthetic/cases") {
      return "CREATE_CASE";
    }
    if (
      method === "POST" &&
      (path === "/synthetic/cases/community-reports" ||
        path === "/synthetic/cases/community-reports/retry-due")
    ) {
      return "CREATE_CASE";
    }
    if (method === "GET") return "READ_CASE";
    if (method !== "POST") return undefined;
    if (path.endsWith("/subjects")) return "ASSOCIATE_SUBJECT";
    if (path.endsWith("/source-references")) return "ASSOCIATE_SOURCE";
    if (path.endsWith("/assignee")) return "ASSIGN_CASE";
    if (path.endsWith("/evidence-references")) return "ADD_EVIDENCE_REFERENCE";
    if (path.endsWith("/close")) return "CLOSE_CASE";
    if (path.endsWith("/reopen")) return "REOPEN_CASE";
    if (path.endsWith("/relations")) return "RELATE_CASE";
    return undefined;
  }
}
