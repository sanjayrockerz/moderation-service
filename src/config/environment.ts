import { createPublicKey } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import {
  localOperationSchema,
  localSourceSchema,
  localSourceOperations,
} from "../modules/local-integrations/source-report.contract.js";

export const serviceGrantSchema = z
  .array(
    z
      .object({
        subject: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/),
        operations: z.array(localOperationSchema).length(1),
        sources: z
          .array(z.union([z.literal("community-service"), localSourceSchema]))
          .length(1),
      })
      .strict()
      .superRefine((grant, ctx) => {
        const source = grant.sources[0]!;
        const expected =
          source === "community-service"
            ? "PROCESS_COMMUNITY_REPORT"
            : localSourceOperations[source];
        const reviewerOperation =
          source === "anonymous-chat" &&
          [
            "REVIEW_ANONYMOUS_CHAT_CASE",
            "DECIDE_ANONYMOUS_CHAT_APPEAL",
          ].includes(grant.operations[0]!);
        if (grant.operations[0] !== expected && !reviewerOperation)
          ctx.addIssue({
            code: "custom",
            message: "operation must match source",
          });
      }),
  )
  .min(1)
  .max(32);

const optionalText = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.string().min(1).max(16_384).optional(),
);

const environmentSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    APP_HOST: z
      .string()
      .refine((value) => isIP(value) !== 0, {
        message: "must be an IP address",
      })
      .default("127.0.0.1"),
    APP_PORT: z.coerce.number().int().min(1).max(65_535).default(3000),
    LOG_LEVEL: z
      .enum(["log", "error", "warn", "debug", "verbose", "fatal"])
      .default("log"),
    POLICY_ACTIVATION_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    SYNTHETIC_POLICY_ADMIN_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    SYNTHETIC_CASES_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    SYNTHETIC_WORKFLOW_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    ANONYMOUS_CHAT_CONNECTOR_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    ANON_READBACK_PRIVATE_KEY_PEM: optionalText,
    SERVICE_AUTH_PUBLIC_KEY_PEM: optionalText,
    SERVICE_AUTH_ISSUER: optionalText,
    SERVICE_AUTH_AUDIENCE: optionalText,
    SERVICE_AUTH_GRANTS_JSON: optionalText,
    SYNTHETIC_ENFORCEMENT_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    LOCAL_SYNTHETIC_ADMIN_TOKEN: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(32).optional(),
    ),
    LOCAL_SYNTHETIC_REVIEWER_TOKEN: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(32).optional(),
    ),
    LOCAL_SYNTHETIC_OBSERVER_TOKEN: z.preprocess(
      (value) => (value === "" ? undefined : value),
      z.string().min(32).optional(),
    ),
    SYNTHETIC_RETENTION_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    SYNTHETIC_LEGAL_HOLD_ENABLED: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    DATABASE_URL: z
      .string()
      .url()
      .refine((value) => value.startsWith("postgresql://"), {
        message: "must use the postgresql protocol",
      }),
  })
  .superRefine((environment, context) => {
    const authSettings = [
      environment.SERVICE_AUTH_PUBLIC_KEY_PEM,
      environment.SERVICE_AUTH_ISSUER,
      environment.SERVICE_AUTH_AUDIENCE,
      environment.SERVICE_AUTH_GRANTS_JSON,
    ];
    if (authSettings.some(Boolean)) {
      try {
        if (!authSettings.every(Boolean)) throw new Error();
        if (
          !/^-----BEGIN (RSA )?PUBLIC KEY-----/.test(
            environment.SERVICE_AUTH_PUBLIC_KEY_PEM!,
          )
        )
          throw new Error();
        const key = createPublicKey(environment.SERVICE_AUTH_PUBLIC_KEY_PEM!);
        if (
          key.asymmetricKeyType !== "rsa" ||
          (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048
        )
          throw new Error();
        const grants = serviceGrantSchema.parse(
          JSON.parse(environment.SERVICE_AUTH_GRANTS_JSON!),
        );
        if (
          new Set(grants.map((grant) => grant.subject)).size !==
            grants.length ||
          (() => {
            const sources = grants
              .filter((grant) => grant.sources[0] !== "realtime")
              .map((grant) =>
                grant.sources[0] === "anonymous-chat"
                  ? grant.operations[0]
                  : grant.sources[0],
              );
            return new Set(sources).size !== sources.length;
          })()
        )
          throw new Error();
      } catch {
        context.addIssue({
          code: "custom",
          path: ["SERVICE_AUTH_PUBLIC_KEY_PEM"],
          message:
            "service authentication requires a valid RSA public key, issuer, audience and unique valid grants",
        });
      }
    }
    if (
      environment.SYNTHETIC_WORKFLOW_ENABLED &&
      (!environment.SYNTHETIC_CASES_ENABLED ||
        !authSettings.every(Boolean) ||
        environment.NODE_ENV === "production")
    ) {
      context.addIssue({
        code: "custom",
        path: ["SYNTHETIC_WORKFLOW_ENABLED"],
        message:
          "requires local synthetic cases and configured service authentication",
      });
    }
    const localTokens = [
      environment.LOCAL_SYNTHETIC_ADMIN_TOKEN,
      environment.LOCAL_SYNTHETIC_REVIEWER_TOKEN,
      environment.LOCAL_SYNTHETIC_OBSERVER_TOKEN,
    ].filter((token): token is string => Boolean(token));
    if (new Set(localTokens).size !== localTokens.length) {
      context.addIssue({
        code: "custom",
        path: ["LOCAL_SYNTHETIC_REVIEWER_TOKEN"],
        message: "local role credentials must be distinct",
      });
    }
    if (
      environment.SYNTHETIC_CASES_ENABLED &&
      (localTokens.length === 0 ||
        !(
          environment.APP_HOST === "::1" ||
          /^127(?:\.\d{1,3}){3}$/.test(environment.APP_HOST)
        ))
    ) {
      context.addIssue({
        code: "custom",
        path: ["SYNTHETIC_CASES_ENABLED"],
        message:
          "local synthetic cases require a role credential and loopback-only bind",
      });
    }
    if (
      environment.SYNTHETIC_ENFORCEMENT_ENABLED &&
      (environment.NODE_ENV !== "development" ||
        !(
          environment.APP_HOST === "::1" ||
          /^127(?:\.\d{1,3}){3}$/.test(environment.APP_HOST)
        ))
    ) {
      context.addIssue({
        code: "custom",
        path: ["SYNTHETIC_ENFORCEMENT_ENABLED"],
        message:
          "synthetic enforcement requires development mode and a loopback bind",
      });
    }
    if (
      environment.NODE_ENV === "production" &&
      environment.POLICY_ACTIVATION_ENABLED
    ) {
      context.addIssue({
        code: "custom",
        path: ["POLICY_ACTIVATION_ENABLED"],
        message:
          "production policy activation remains disabled pending approval",
      });
    }
    if (
      environment.NODE_ENV === "production" &&
      (environment.SYNTHETIC_POLICY_ADMIN_ENABLED ||
        environment.SYNTHETIC_CASES_ENABLED ||
        environment.SYNTHETIC_ENFORCEMENT_ENABLED ||
        environment.LOCAL_SYNTHETIC_ADMIN_TOKEN ||
        environment.LOCAL_SYNTHETIC_REVIEWER_TOKEN ||
        environment.LOCAL_SYNTHETIC_OBSERVER_TOKEN)
    ) {
      context.addIssue({
        code: "custom",
        path: ["SYNTHETIC_CASES_ENABLED"],
        message: "synthetic features cannot be enabled in production",
      });
    }
    if (
      environment.SYNTHETIC_POLICY_ADMIN_ENABLED &&
      !environment.SYNTHETIC_CASES_ENABLED
    ) {
      context.addIssue({
        code: "custom",
        path: ["SYNTHETIC_POLICY_ADMIN_ENABLED"],
        message: "requires local synthetic case authentication",
      });
    }
    if (
      environment.SYNTHETIC_RETENTION_ENABLED ||
      environment.SYNTHETIC_LEGAL_HOLD_ENABLED
    ) {
      context.addIssue({
        code: "custom",
        path: ["SYNTHETIC_RETENTION_ENABLED"],
        message:
          "retention and legal-hold behavior remain disabled pending approved rules",
      });
    }
  });

export type AppEnvironment = z.infer<typeof environmentSchema>;

export function validateEnvironment(
  environment: Record<string, unknown>,
): AppEnvironment {
  const result = environmentSchema.safeParse(environment);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`,
    );
    throw new Error(`Invalid environment configuration: ${issues.join("; ")}`);
  }
  return result.data;
}
