import type { SyntheticDecisionResult } from "./contracts.js";
export interface SyntheticFindingRecord {
  readonly recordType: "FINDING";
  readonly assessmentId: string;
  readonly ordinal: number;
  readonly categoryId: string;
  readonly outcome: "PRESENT" | "ABSENT" | "INDETERMINATE";
  readonly sourceRef: string;
  readonly sourceRevision: string;
  readonly syntheticOnly: true;
}

/** Persist only findings bound to the validated request, never mismatched provider output. */
export function boundSyntheticFindings(
  decision: SyntheticDecisionResult,
): readonly SyntheticFindingRecord[] {
  const result = decision.assessment;
  if (
    !result ||
    result.status !== "AVAILABLE" ||
    decision.outcome === "STALE_SOURCE_REVISION" ||
    decision.outcome === "CONTEXT_PROVENANCE_MISMATCH" ||
    result.assessment.assessmentId !== decision.assessmentId ||
    result.assessment.subject.sourceSystem !== decision.subject.sourceSystem ||
    result.assessment.subject.kind !== decision.subject.kind ||
    result.provenance.subjectRevision !== decision.subject.revision ||
    result.provenance.sourceRef !== decision.source.localId ||
    result.provenance.sourceRevision !== decision.source.revision ||
    result.assessment.subject.localId !== decision.subject.localId ||
    result.assessment.subject.revision !== decision.subject.revision
  )
    return [];
  return result.assessment.findings.flatMap((finding, ordinal) =>
    finding.source.sourceSystem === decision.source.sourceSystem &&
    finding.source.recordType === decision.source.recordType &&
    finding.source.localId === decision.source.localId &&
    finding.source.revision === decision.source.revision
      ? [
          {
            recordType: "FINDING" as const,
            assessmentId: decision.assessmentId,
            ordinal,
            categoryId: finding.categoryId,
            outcome: finding.outcome,
            sourceRef: finding.source.localId,
            sourceRevision: finding.source.revision,
            syntheticOnly: true as const,
          },
        ]
      : [],
  );
}
