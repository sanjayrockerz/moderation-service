import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { SyntheticCasePrincipal } from "../../cases/application/case-authorization.port.js";
export type PolicyAdminAction =
  "READ_POLICY" | "CREATE_POLICY" | "CREATE_VERSION" | "TRANSITION_LIFECYCLE";

export const POLICY_AUTHORIZATION = Symbol("POLICY_AUTHORIZATION");
export const POLICY_ACTIVATION_GATE = Symbol("POLICY_ACTIVATION_GATE");
export const POLICY_REPOSITORY = Symbol("POLICY_REPOSITORY");

export interface AuthorizedPolicyActor {
  /** Stable, purpose-scoped reference supplied by a trusted identity adapter. */
  readonly actorRef: string;
}

export interface PolicyAuthorizationPort {
  authorize(
    action: PolicyAdminAction,
    policyKey: string,
    principal?: SyntheticCasePrincipal,
  ): Promise<AuthorizedPolicyActor>;
}

export interface PolicyActivationGate {
  isEnabled(): boolean;
}

@Injectable()
export class UnconfiguredPolicyAuthorization implements PolicyAuthorizationPort {
  async authorize(): Promise<AuthorizedPolicyActor> {
    throw new ForbiddenException(
      "Policy administration is unavailable until trusted authorization is configured",
    );
  }
}

/** Local test authority only. The principal must come from the token guard. */
@Injectable()
export class LocalSyntheticPolicyAuthorization implements PolicyAuthorizationPort {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  async authorize(
    action: PolicyAdminAction,
    policyKey: string,
    principal?: SyntheticCasePrincipal,
  ): Promise<AuthorizedPolicyActor> {
    if (
      this.config.get("NODE_ENV") === "production" ||
      !this.config.get<boolean>("SYNTHETIC_POLICY_ADMIN_ENABLED") ||
      !/^synthetic\.test\.[a-z0-9][a-z0-9._/-]{0,95}$/.test(policyKey) ||
      !principal ||
      (principal.role !== "SYNTHETIC_ADMIN" &&
        !(action === "READ_POLICY" && principal.role === "SYNTHETIC_OBSERVER"))
    ) {
      throw new ForbiddenException("Policy administration denied");
    }
    return { actorRef: principal.actorRef };
  }
}
