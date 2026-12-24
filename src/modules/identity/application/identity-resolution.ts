import { Inject, Injectable } from "@nestjs/common";
import { z } from "zod";
import { sourceSystemIdSchema } from "../../domain-contracts/domain/contracts.js";

const scopedPseudonymSchema = z
  .string()
  .regex(/^opaque:[a-z][a-z0-9-]{0,62}:[a-f0-9]{32,64}$/);
// Namespace validation is structural. Production must provide an approved
// source-keyed pseudonym derivation through an audited resolver adapter.
const principalRefSchema = z.string().regex(/^principal:[a-f0-9]{32,64}$/);

export const identityResolutionRequestSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    requestRef: z
      .string()
      .regex(/^synthetic:identity-request:[a-z0-9][a-z0-9-]{0,63}$/),
    purposeRef: z.string().regex(/^purpose:[a-z0-9][a-z0-9.-]{0,63}$/),
    sourceSystem: sourceSystemIdSchema,
    subjectRef: z
      .object({
        sourceSystem: sourceSystemIdSchema,
        pseudonymRef: scopedPseudonymSchema,
      })
      .strict(),
  })
  .strict()
  .superRefine((request, context) => {
    if (request.subjectRef.sourceSystem !== request.sourceSystem) {
      context.addIssue({
        code: "custom",
        path: ["subjectRef", "sourceSystem"],
        message: "Subject reference must remain scoped to its source",
      });
    }
    if (
      !request.subjectRef.pseudonymRef.startsWith(
        `opaque:${request.sourceSystem}:`,
      )
    ) {
      context.addIssue({
        code: "custom",
        path: ["subjectRef", "pseudonymRef"],
        message: "Pseudonym must be namespaced to its source system",
      });
    }
  });

const identityResolverResultSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("RESOLVED"),
      sourceSystem: sourceSystemIdSchema,
      pseudonymRef: scopedPseudonymSchema,
    })
    .strict(),
  z.object({ status: z.literal("NOT_FOUND") }).strict(),
  z.object({ status: z.literal("STALE") }).strict(),
  z.object({ status: z.literal("UNAVAILABLE") }).strict(),
]);

export type IdentityResolutionRequest = z.infer<
  typeof identityResolutionRequestSchema
>;
export type IdentityResolverResult = z.infer<
  typeof identityResolverResultSchema
>;

export type IdentityAccessAuditOutcome =
  | "DENIED"
  | "AUTHORIZATION_UNAVAILABLE"
  | "AUTHORIZED"
  | "RESOLVED"
  | "NOT_FOUND"
  | "STALE"
  | "UNAVAILABLE";

export interface IdentityResolutionAuthorization {
  authorize(input: {
    callerRef: string;
    request: IdentityResolutionRequest;
  }): Promise<boolean>;
}

export interface IdentityResolver {
  resolve(request: IdentityResolutionRequest): Promise<unknown>;
}

/** Audit events intentionally omit caller and subject pseudonyms. */
export interface IdentityAccessAudit {
  append(event: {
    requestRef: string;
    sourceSystem: string;
    purposeRef: string;
    outcome: IdentityAccessAuditOutcome;
  }): Promise<void>;
}

export const IDENTITY_RESOLUTION_AUTHORIZATION = Symbol(
  "IDENTITY_RESOLUTION_AUTHORIZATION",
);
export const IDENTITY_RESOLVER = Symbol("IDENTITY_RESOLVER");
export const IDENTITY_ACCESS_AUDIT = Symbol("IDENTITY_ACCESS_AUDIT");

export type IdentityResolutionResult =
  | { readonly status: "DENIED"; readonly syntheticOnly: true }
  | { readonly status: "AUDIT_UNAVAILABLE"; readonly syntheticOnly: true }
  | { readonly status: "UNAVAILABLE"; readonly syntheticOnly: true }
  | { readonly status: "NOT_FOUND"; readonly syntheticOnly: true }
  | { readonly status: "STALE"; readonly syntheticOnly: true }
  | {
      readonly status: "RESOLVED";
      readonly sourceSystem: string;
      readonly pseudonymRef: string;
      readonly syntheticOnly: true;
    };

@Injectable()
export class DenyAllIdentityResolutionAuthorization implements IdentityResolutionAuthorization {
  async authorize(): Promise<boolean> {
    return false;
  }
}

@Injectable()
export class UnavailableIdentityResolver implements IdentityResolver {
  async resolve(): Promise<unknown> {
    return { status: "UNAVAILABLE" };
  }
}

/** No application adapter is registered until an audited durable store is approved. */
@Injectable()
export class UnavailableIdentityAccessAudit implements IdentityAccessAudit {
  async append(): Promise<void> {
    throw new Error("Identity access audit is unavailable");
  }
}

@Injectable()
export class IdentityResolutionService {
  constructor(
    @Inject(IDENTITY_RESOLUTION_AUTHORIZATION)
    private readonly authorization: IdentityResolutionAuthorization,
    @Inject(IDENTITY_RESOLVER)
    private readonly resolver: IdentityResolver,
    @Inject(IDENTITY_ACCESS_AUDIT)
    private readonly audit: IdentityAccessAudit,
  ) {}

  async resolve(
    requestInput: unknown,
    callerRefInput: unknown,
  ): Promise<IdentityResolutionResult> {
    const request = identityResolutionRequestSchema.parse(requestInput);
    const callerRef = principalRefSchema.parse(callerRefInput);

    let authorized: boolean;
    try {
      authorized = await this.authorization.authorize({ callerRef, request });
    } catch {
      const audited = await this.appendAudit(
        request,
        "AUTHORIZATION_UNAVAILABLE",
      );
      return audited
        ? { status: "DENIED", syntheticOnly: true }
        : { status: "AUDIT_UNAVAILABLE", syntheticOnly: true };
    }

    if (!authorized) {
      const audited = await this.appendAudit(request, "DENIED");
      return audited
        ? { status: "DENIED", syntheticOnly: true }
        : { status: "AUDIT_UNAVAILABLE", syntheticOnly: true };
    }

    // An authorization audit must succeed before the resolver is called.
    if (!(await this.appendAudit(request, "AUTHORIZED"))) {
      return { status: "AUDIT_UNAVAILABLE", syntheticOnly: true };
    }

    let parsed: IdentityResolverResult;
    try {
      const resolution = identityResolverResultSchema.safeParse(
        await this.resolver.resolve(request),
      );
      if (
        !resolution.success ||
        (resolution.data.status === "RESOLVED" &&
          (resolution.data.sourceSystem !== request.sourceSystem ||
            !resolution.data.pseudonymRef.startsWith(
              `opaque:${request.sourceSystem}:`,
            )))
      ) {
        parsed = { status: "UNAVAILABLE" };
      } else {
        parsed = resolution.data;
      }
    } catch {
      parsed = { status: "UNAVAILABLE" };
    }

    if (!(await this.appendAudit(request, parsed.status))) {
      return { status: "AUDIT_UNAVAILABLE", syntheticOnly: true };
    }
    return parsed.status === "RESOLVED"
      ? {
          status: "RESOLVED",
          sourceSystem: parsed.sourceSystem,
          pseudonymRef: parsed.pseudonymRef,
          syntheticOnly: true,
        }
      : { status: parsed.status, syntheticOnly: true };
  }

  private async appendAudit(
    request: IdentityResolutionRequest,
    outcome: IdentityAccessAuditOutcome,
  ): Promise<boolean> {
    try {
      await this.audit.append({
        requestRef: request.requestRef,
        sourceSystem: request.sourceSystem,
        purposeRef: request.purposeRef,
        outcome,
      });
      return true;
    } catch {
      return false;
    }
  }
}
