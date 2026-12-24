import { z } from "zod";
import { Inject, Injectable } from "@nestjs/common";

const ref = z.string().regex(/^synthetic:[a-z0-9][a-z0-9:._/-]{0,120}$/);
const contextField = z.enum(["subjectRef", "sourceRef", "revision"]);

/** This internal contract is test-only and contains references, never source content. */
export const syntheticContextRequestSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    requestRef: ref,
    purpose: z.literal("SYNTHETIC_CASE_REVIEW"),
    sourceSystem: z.literal("synthetic-test"),
    subjectRef: ref,
    sourceRef: ref,
    expectedRevision: ref,
    requestedFields: z.array(contextField).min(1).max(3),
  })
  .strict()
  .superRefine((request, context) => {
    if (
      new Set(request.requestedFields).size !== request.requestedFields.length
    ) {
      context.addIssue({
        code: "custom",
        path: ["requestedFields"],
        message: "requested fields must be unique",
      });
    }
  });

const sourceResultSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("UNAVAILABLE") }).strict(),
  z.object({ status: z.literal("UNSUPPORTED") }).strict(),
  z
    .object({
      status: z.literal("AVAILABLE"),
      revision: ref,
      fields: z
        .object({
          subjectRef: ref.optional(),
          sourceRef: ref.optional(),
          revision: ref.optional(),
        })
        .strict(),
    })
    .strict(),
]);

export const syntheticContextResultSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    requestRef: ref,
    purpose: z.literal("SYNTHETIC_CASE_REVIEW"),
    status: z.enum([
      "AVAILABLE",
      "DENIED",
      "UNAVAILABLE",
      "STALE",
      "INCOMPLETE",
      "UNSUPPORTED",
    ]),
    sourceSystem: z.literal("synthetic-test"),
    revision: ref.nullable(),
    fields: z.record(z.string(), ref),
    audit: z
      .object({
        callerRef: z
          .string()
          .regex(/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/),
        requestedFields: z.array(contextField),
        result: z.enum([
          "AVAILABLE",
          "DENIED",
          "UNAVAILABLE",
          "STALE",
          "INCOMPLETE",
          "UNSUPPORTED",
        ]),
      })
      .strict(),
    syntheticOnly: z.literal(true),
  })
  .strict();

export type SyntheticContextRequest = z.infer<
  typeof syntheticContextRequestSchema
>;
export type SyntheticContextResult = z.infer<
  typeof syntheticContextResultSchema
>;

export const SYNTHETIC_CONTEXT_AUTHORIZATION = Symbol(
  "SYNTHETIC_CONTEXT_AUTHORIZATION",
);
export const SYNTHETIC_CONTEXT_SOURCE = Symbol("SYNTHETIC_CONTEXT_SOURCE");

export interface SyntheticContextAuthorization {
  authorize(input: {
    callerRef: string;
    purpose: "SYNTHETIC_CASE_REVIEW";
    sourceSystem: "synthetic-test";
    requestedFields: readonly z.infer<typeof contextField>[];
  }): Promise<boolean>;
}

export interface SyntheticContextSource {
  read(input: SyntheticContextRequest): Promise<unknown>;
}

export class DenyAllSyntheticContextAuthorization implements SyntheticContextAuthorization {
  async authorize(): Promise<boolean> {
    return false;
  }
}

export class UnavailableSyntheticContextSource implements SyntheticContextSource {
  async read(): Promise<unknown> {
    return { status: "UNAVAILABLE" };
  }
}

function result(
  request: SyntheticContextRequest,
  callerRef: string,
  status: SyntheticContextResult["status"],
  revision: string | null = null,
  fields: Record<string, string> = {},
): SyntheticContextResult {
  return syntheticContextResultSchema.parse({
    contractVersion: "1.0",
    requestRef: request.requestRef,
    purpose: request.purpose,
    status,
    sourceSystem: request.sourceSystem,
    revision,
    fields,
    audit: {
      callerRef,
      requestedFields: request.requestedFields,
      result: status,
    },
    syntheticOnly: true,
  });
}

/** Fail-closed, reference-only context seam. It cannot retrieve production sources. */
@Injectable()
export class SyntheticContextAccess {
  constructor(
    @Inject(SYNTHETIC_CONTEXT_AUTHORIZATION)
    private readonly authorization: SyntheticContextAuthorization,
    @Inject(SYNTHETIC_CONTEXT_SOURCE)
    private readonly source: SyntheticContextSource,
  ) {}

  /** Check permission without reading a provider or a protected repository. */
  async permits(
    input: unknown,
    authenticatedCallerRef: unknown,
  ): Promise<boolean> {
    const request = syntheticContextRequestSchema.parse(input);
    const callerRef = z
      .string()
      .regex(/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/)
      .parse(authenticatedCallerRef);
    try {
      return await this.authorization.authorize({
        callerRef,
        purpose: request.purpose,
        sourceSystem: request.sourceSystem,
        requestedFields: request.requestedFields,
      });
    } catch {
      return false;
    }
  }

  async retrieve(
    input: unknown,
    authenticatedCallerRef: unknown,
  ): Promise<SyntheticContextResult> {
    const request = syntheticContextRequestSchema.parse(input);
    const callerRef = z
      .string()
      .regex(/^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$/)
      .parse(authenticatedCallerRef);
    try {
      const authorized = await this.authorization.authorize({
        callerRef,
        purpose: request.purpose,
        sourceSystem: request.sourceSystem,
        requestedFields: request.requestedFields,
      });
      if (!authorized) return result(request, callerRef, "DENIED");
    } catch {
      return result(request, callerRef, "DENIED");
    }

    let raw: unknown;
    try {
      raw = await this.source.read(request);
    } catch {
      return result(request, callerRef, "UNAVAILABLE");
    }
    const parsed = sourceResultSchema.safeParse(raw);
    if (!parsed.success) return result(request, callerRef, "UNAVAILABLE");
    if (parsed.data.status === "UNAVAILABLE") {
      return result(request, callerRef, "UNAVAILABLE");
    }
    if (parsed.data.status === "UNSUPPORTED") {
      return result(request, callerRef, "UNSUPPORTED");
    }
    if (parsed.data.revision !== request.expectedRevision) {
      return result(request, callerRef, "STALE");
    }

    const fields: Record<string, string> = {};
    for (const field of request.requestedFields) {
      const value = parsed.data.fields[field];
      if (!value)
        return result(request, callerRef, "INCOMPLETE", parsed.data.revision);
      const expected =
        field === "subjectRef"
          ? request.subjectRef
          : field === "sourceRef"
            ? request.sourceRef
            : request.expectedRevision;
      if (value !== expected) return result(request, callerRef, "STALE");
      fields[field] = value;
    }
    return result(
      request,
      callerRef,
      "AVAILABLE",
      parsed.data.revision,
      fields,
    );
  }
}
