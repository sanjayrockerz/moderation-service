import { Injectable } from "@nestjs/common";
import type { CaseAction, CaseWriteActor } from "./case.repository.js";

export const CASE_AUTHORIZATION = Symbol("CASE_AUTHORIZATION");
export const CASE_FOUNDATION_GATE = Symbol("CASE_FOUNDATION_GATE");
export const CASE_REPOSITORY = Symbol("CASE_REPOSITORY");

export class CaseAuthorizationDeniedError extends Error {
  constructor() {
    super("Synthetic case access denied");
    this.name = "CaseAuthorizationDeniedError";
  }
}

export type SyntheticCaseRole =
  "SYNTHETIC_ADMIN" | "SYNTHETIC_REVIEWER" | "SYNTHETIC_OBSERVER";

/** Created only by the local bearer-token authenticator; never from request JSON. */
export interface SyntheticCasePrincipal {
  readonly actorRef: string;
  readonly role: SyntheticCaseRole;
}

export interface CaseAuthorizationPort {
  authorize(
    action: CaseAction,
    caseKey: string,
    principal?: SyntheticCasePrincipal,
  ): Promise<CaseWriteActor>;
}

export interface SyntheticCaseFoundationGate {
  isEnabled(): boolean;
  canRecordSyntheticAudit(): boolean;
}

@Injectable()
export class UnconfiguredCaseAuthorization implements CaseAuthorizationPort {
  async authorize(): Promise<CaseWriteActor> {
    throw new CaseAuthorizationDeniedError();
  }
}

export class LocalSyntheticCaseAuthorization implements CaseAuthorizationPort {
  async authorize(
    action: CaseAction,
    _caseKey: string,
    principal?: SyntheticCasePrincipal,
  ): Promise<CaseWriteActor> {
    if (!principal) throw new CaseAuthorizationDeniedError();
    const readOnly = new Set<CaseAction>(["READ_CASE"]);
    const reviewerActions = new Set<CaseAction>([
      "READ_CASE",
      "READ_EVIDENCE_REFERENCE",
      "ASSOCIATE_SUBJECT",
      "ASSOCIATE_SOURCE",
      "ASSIGN_CASE",
      "CLOSE_CASE",
      "REOPEN_CASE",
      "RELATE_CASE",
      "ADD_EVIDENCE_REFERENCE",
    ]);
    const allowed =
      principal.role === "SYNTHETIC_ADMIN" ||
      (principal.role === "SYNTHETIC_OBSERVER" && readOnly.has(action)) ||
      (principal.role === "SYNTHETIC_REVIEWER" && reviewerActions.has(action));
    if (!allowed) throw new CaseAuthorizationDeniedError();
    return { actorRef: principal.actorRef };
  }
}
