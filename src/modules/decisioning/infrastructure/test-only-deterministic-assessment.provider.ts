import { syntheticAssessmentRequestSchema } from "../domain/contracts.js";
import type {
  AssessmentProviderResult,
  SyntheticAssessmentRequest,
} from "../domain/contracts.js";
import type { SyntheticAssessmentProvider } from "../application/decision-pipeline.js";

const PROVIDER_REF = "synthetic:provider:deterministic-test";
const PROVIDER_VERSION = "1.0.0";
const RULE_VERSION = "synthetic:rules:test-fixture:v1";
const ASSESSED_AT = "2026-12-14T00:00:00.000Z";
const MAX_INPUT_BYTES = 8_192;

/** Explicit test provider. It is never registered by the production AppModule. */
export class TestOnlyDeterministicAssessmentProvider implements SyntheticAssessmentProvider {
  async assess(
    input: SyntheticAssessmentRequest,
    signal?: AbortSignal,
  ): Promise<AssessmentProviderResult> {
    const request = syntheticAssessmentRequestSchema.parse(input);
    const provenance = {
      subjectRevision: request.subject.revision,
      sourceRef: request.source.localId,
      sourceRevision: request.source.revision,
      contextRefs: request.contexts.map((item) => item.localId),
    };
    const base = {
      providerRef: PROVIDER_REF,
      providerVersion: PROVIDER_VERSION,
      ruleVersion: RULE_VERSION,
      provenance,
    };
    if (Buffer.byteLength(JSON.stringify(request), "utf8") > MAX_INPUT_BYTES) {
      return {
        ...base,
        status: "UNSUPPORTED",
        completeness: "PARTIAL",
        uncertainty: "UNSUPPORTED",
      };
    }
    if (signal?.aborted) {
      return {
        ...base,
        status: "TIMEOUT",
        completeness: "UNAVAILABLE",
        uncertainty: "PRESENT",
      };
    }
    if (request.fixture === "UNSUPPORTED") {
      return {
        ...base,
        status: "UNSUPPORTED",
        completeness: "PARTIAL",
        uncertainty: "UNSUPPORTED",
      };
    }
    if (request.fixture === "UNAVAILABLE") {
      return {
        ...base,
        status: "UNAVAILABLE",
        completeness: "UNAVAILABLE",
        uncertainty: "PRESENT",
      };
    }
    if (request.fixture === "FAILED") {
      return {
        ...base,
        status: "FAILED",
        completeness: "UNAVAILABLE",
        uncertainty: "PRESENT",
      };
    }

    const findingOutcome =
      request.fixture === "FINDING_ABSENT"
        ? "ABSENT"
        : request.fixture === "UNCERTAIN"
          ? "INDETERMINATE"
          : "PRESENT";
    return {
      ...base,
      status: "AVAILABLE",
      completeness: "COMPLETE",
      uncertainty: findingOutcome === "INDETERMINATE" ? "PRESENT" : "NONE",
      assessment: {
        recordType: "ASSESSMENT",
        contractVersion: request.contractVersion,
        assessmentId: request.assessmentId,
        subject: request.subject,
        contexts: request.contexts,
        status: "COMPLETE",
        findings: [
          {
            recordType: "FINDING",
            categoryId: "synthetic:test:fixture-finding",
            outcome: findingOutcome,
            source: request.source,
          },
        ],
        assessedAt: ASSESSED_AT,
        extensions: [],
      },
    };
  }
}
