import { constants, createHash, createPublicKey, verify } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { z } from "zod";
import { serviceGrantSchema } from "../../config/environment.js";

const headerSchema = z
  .object({
    alg: z.literal("RS256"),
    typ: z.literal("JWT"),
    kid: z
      .string()
      .regex(/^[a-zA-Z0-9._-]{1,128}$/)
      .optional(),
  })
  .strict();
const baseClaimsSchema = z
  .object({
    iss: z.string().max(256),
    aud: z.string().max(256),
    sub: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/),
    iat: z.number().int().nonnegative(),
    exp: z.number().int().nonnegative(),
    nbf: z.number().int().nonnegative().optional(),
  })
  .strict();

import {
  localOperationSchema,
  type LocalSource,
} from "../local-integrations/source-report.contract.js";
export type ServiceOperation = z.infer<typeof localOperationSchema>;
export type ServiceSource = "community-service" | LocalSource;

const workloadClaimsSchema = baseClaimsSchema
  .extend({
    service: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/),
    scope: z
      .array(
        z.string().regex(/^moderation:[a-z-]+:(report|receipt|review|appeal)$/),
      )
      .length(1),
    jti: z.uuid(),
  })
  .strict();
const claimsSchema = z.union([baseClaimsSchema, workloadClaimsSchema]);
const requiredScope: Record<ServiceSource, string> = {
  "community-service": "moderation:community-service:report",
  "anonymous-chat": "moderation:anonymous-chat:report",
  "normal-dm": "moderation:normal-dm:report",
  "normal-group-chat": "moderation:normal-group-chat:report",
  "community-messaging": "moderation:community-messaging:report",
  realtime: "moderation:realtime:receipt",
};
const requiredOperationScope: Partial<Record<ServiceOperation, string>> = {
  REVIEW_ANONYMOUS_CHAT_CASE: "moderation:anonymous-chat:review",
  DECIDE_ANONYMOUS_CHAT_APPEAL: "moderation:anonymous-chat:appeal",
};
export interface TrustedServiceIdentity {
  readonly serviceRef: string;
  readonly actorRef: string;
  readonly subject: string;
  readonly scopes?: readonly string[];
}

function decode(segment: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) throw new Error();
  const bytes = Buffer.from(segment, "base64url");
  if (bytes.toString("base64url") !== segment) throw new Error();
  return bytes;
}

/** Verifies a locally pinned issuer key. No key URLs or caller-provided grants. */
@Injectable()
export class ServiceIdentityService {
  constructor(@Inject(ConfigService) private readonly config: ConfigService) {}

  authenticate(
    authorization: string | undefined,
  ): TrustedServiceIdentity | null {
    const key = this.config.get<string>("SERVICE_AUTH_PUBLIC_KEY_PEM");
    const issuer = this.config.get<string>("SERVICE_AUTH_ISSUER");
    const audience = this.config.get<string>("SERVICE_AUTH_AUDIENCE");
    if (!key || !issuer || !audience) return null;
    const match = /^Bearer ([A-Za-z0-9_.-]{1,4096})$/.exec(authorization ?? "");
    if (!match) return null;
    try {
      const parts = match[1]!.split(".");
      if (parts.length !== 3) return null;
      const [header, payload, signature] = parts as [string, string, string];
      if (
        !headerSchema.safeParse(JSON.parse(decode(header).toString("utf8")))
          .success
      )
        return null;
      const publicKey = createPublicKey(key);
      if (
        publicKey.asymmetricKeyType !== "rsa" ||
        (publicKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
      )
        return null;
      if (
        !verify(
          "RSA-SHA256",
          Buffer.from(header + "." + payload),
          { key: publicKey, padding: constants.RSA_PKCS1_PADDING },
          decode(signature),
        )
      )
        return null;
      const claims = claimsSchema.parse(
        JSON.parse(decode(payload).toString("utf8")),
      );
      if ("service" in claims && claims.service !== claims.sub) return null;
      const now = Math.floor(Date.now() / 1000);
      if (
        claims.iss !== issuer ||
        claims.aud !== audience ||
        claims.exp <= now ||
        claims.iat > now + 5 ||
        claims.exp <= claims.iat ||
        claims.exp - claims.iat > 300 ||
        (claims.nbf !== undefined && claims.nbf > now)
      )
        return null;
      const serviceRef =
        "service:" +
        createHash("sha256")
          .update(JSON.stringify([issuer, claims.sub]))
          .digest("hex");
      return {
        serviceRef,
        actorRef: "synthetic:actor:svc-" + serviceRef.slice(8, 48),
        subject: claims.sub,
        ...("scope" in claims ? { scopes: claims.scope } : {}),
      };
    } catch {
      return null;
    }
  }

  permits(
    identity: TrustedServiceIdentity,
    operation: ServiceOperation,
    source: ServiceSource,
  ): boolean {
    try {
      if (
        identity.scopes
          ? !identity.scopes.includes(
              requiredOperationScope[operation] ?? requiredScope[source],
            )
          : source !== "community-service"
      )
        return false;
      const grants = serviceGrantSchema.parse(
        JSON.parse(this.config.getOrThrow<string>("SERVICE_AUTH_GRANTS_JSON")),
      );
      return grants.some(
        (grant) =>
          grant.subject === identity.subject &&
          grant.operations.includes(operation) &&
          grant.sources.includes(source),
      );
    } catch {
      return false;
    }
  }

  permitsSyntheticContext(actorRef: string): boolean {
    try {
      const issuer = this.config.getOrThrow<string>("SERVICE_AUTH_ISSUER");
      const grants = serviceGrantSchema.parse(
        JSON.parse(this.config.getOrThrow<string>("SERVICE_AUTH_GRANTS_JSON")),
      );
      return grants.some((grant) => {
        const hash = createHash("sha256")
          .update(JSON.stringify([issuer, grant.subject]))
          .digest("hex");
        return (
          actorRef === "synthetic:actor:svc-" + hash.slice(0, 40) &&
          ((grant.operations.includes("PROCESS_COMMUNITY_REPORT") &&
            grant.sources.includes("community-service")) ||
            (grant.sources.some(
              (source) =>
                source !== "community-service" && source !== "realtime",
            ) &&
              grant.operations.some((operation) =>
                [
                  "PROCESS_ANONYMOUS_CHAT_REPORT",
                  "PROCESS_DM_REPORT",
                  "PROCESS_GROUP_REPORT",
                  "PROCESS_COMMUNITY_MESSAGE_REPORT",
                ].includes(operation),
              )))
        );
      });
    } catch {
      return false;
    }
  }

  /** Local workload recognition only; grants no profile or identity access. */
  recognizesLocalWorkload(identity: TrustedServiceIdentity): boolean {
    try {
      const grants = serviceGrantSchema.parse(
        JSON.parse(this.config.getOrThrow<string>("SERVICE_AUTH_GRANTS_JSON")),
      );
      return grants.some(
        (grant) =>
          grant.subject === identity.subject &&
          this.permits(identity, grant.operations[0]!, grant.sources[0]!),
      );
    } catch {
      return false;
    }
  }
}
