import { z } from "zod";

const syntheticRef = z
  .string()
  .regex(/^synthetic:[a-z0-9][a-z0-9:._/-]{0,120}$/);

export const syntheticEvidenceObservationSchema = z
  .object({
    evidenceKey: syntheticRef,
    sourceRef: syntheticRef,
    expectedRevision: syntheticRef,
    observedRevision: syntheticRef.optional(),
    availability: z.enum([
      "AVAILABLE",
      "INCOMPLETE",
      "UNAVAILABLE",
      "STALE",
      "CONFLICTING",
    ]),
  })
  .strict();

export const syntheticEvidenceIntegritySchema = z
  .object({
    status: z.enum([
      "NOT_ASSESSED",
      "VALIDATED_REFERENCES",
      "INSUFFICIENT_REFERENCES",
      "STALE_REFERENCES",
      "UNAVAILABLE_REFERENCES",
      "CONFLICTING_REFERENCES",
    ]),
    evidenceKeys: z.array(syntheticRef).max(32),
    reasons: z
      .array(
        z.enum([
          "NO_REFERENCES_PROVIDED",
          "REFERENCE_MISSING_FIELDS",
          "SOURCE_UNAVAILABLE",
          "REVISION_STALE",
          "REFERENCE_CONFLICT",
          "REFERENCE_DUPLICATED",
          "REFERENCES_MATCHED_REQUEST",
        ]),
      )
      .max(32),
    scope: z.literal("REFERENCE_INTEGRITY_ONLY"),
  })
  .strict();

export type SyntheticEvidenceObservation = z.infer<
  typeof syntheticEvidenceObservationSchema
>;
export type SyntheticEvidenceIntegrity = z.infer<
  typeof syntheticEvidenceIntegritySchema
>;

/** Checks reference integrity only; it does not establish product evidence sufficiency. */
export function assessSyntheticEvidenceIntegrity(
  raw: unknown,
  expectedSource?: { sourceRef: string; revision: string },
): SyntheticEvidenceIntegrity {
  const observations = z
    .array(syntheticEvidenceObservationSchema)
    .max(32)
    .parse(raw);
  if (observations.length === 0) {
    return {
      status: "INSUFFICIENT_REFERENCES",
      evidenceKeys: [],
      reasons: ["NO_REFERENCES_PROVIDED"],
      scope: "REFERENCE_INTEGRITY_ONLY",
    };
  }

  const keyCounts = new Map<string, number>();
  for (const item of observations) {
    keyCounts.set(item.evidenceKey, (keyCounts.get(item.evidenceKey) ?? 0) + 1);
  }
  const duplicate = [...keyCounts.values()].some((count) => count > 1);
  const statuses = new Set(observations.map((item) => item.availability));
  const sourceMismatch =
    expectedSource !== undefined &&
    observations.some((item) => item.sourceRef !== expectedSource.sourceRef);
  const expectedRevisionMismatch =
    expectedSource !== undefined &&
    observations.some(
      (item) => item.expectedRevision !== expectedSource.revision,
    );
  const stale = observations.some(
    (item) =>
      item.availability === "STALE" ||
      (item.availability === "AVAILABLE" &&
        item.observedRevision !== undefined &&
        item.observedRevision !== item.expectedRevision),
  );
  const incomplete = observations.some(
    (item) =>
      item.availability === "INCOMPLETE" ||
      !item.sourceRef ||
      !item.expectedRevision ||
      !item.observedRevision,
  );
  const conflicting =
    duplicate || sourceMismatch || statuses.has("CONFLICTING");
  const unavailable = statuses.has("UNAVAILABLE");

  if (conflicting) {
    return {
      status: "CONFLICTING_REFERENCES",
      evidenceKeys: observations.map((item) => item.evidenceKey),
      reasons: [duplicate ? "REFERENCE_DUPLICATED" : "REFERENCE_CONFLICT"],
      scope: "REFERENCE_INTEGRITY_ONLY",
    };
  }
  if (stale || expectedRevisionMismatch) {
    return {
      status: "STALE_REFERENCES",
      evidenceKeys: observations.map((item) => item.evidenceKey),
      reasons: ["REVISION_STALE"],
      scope: "REFERENCE_INTEGRITY_ONLY",
    };
  }
  if (unavailable) {
    return {
      status: "UNAVAILABLE_REFERENCES",
      evidenceKeys: observations.map((item) => item.evidenceKey),
      reasons: ["SOURCE_UNAVAILABLE"],
      scope: "REFERENCE_INTEGRITY_ONLY",
    };
  }
  if (incomplete) {
    return {
      status: "INSUFFICIENT_REFERENCES",
      evidenceKeys: observations.map((item) => item.evidenceKey),
      reasons: ["REFERENCE_MISSING_FIELDS"],
      scope: "REFERENCE_INTEGRITY_ONLY",
    };
  }
  return {
    status: "VALIDATED_REFERENCES",
    evidenceKeys: observations.map((item) => item.evidenceKey),
    reasons: ["REFERENCES_MATCHED_REQUEST"],
    scope: "REFERENCE_INTEGRITY_ONLY",
  };
}
