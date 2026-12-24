import { createHash } from "node:crypto";
import { Inject, Injectable, Optional } from "@nestjs/common";
import { ZodError } from "zod";
import {
  contextForSubject,
  planPolicyPrecedence,
  type PolicyCandidate,
} from "../../policy/domain/policy-precedence.js";
import {
  assessmentProviderResultSchema,
  syntheticDecisionRequestSchema,
  syntheticDecisionResultSchema,
  syntheticPolicyFixturesSchema,
} from "../domain/contracts.js";
import type {
  AssessmentProviderResult,
  SyntheticAssessmentRequest,
  SyntheticDecisionRequest,
  SyntheticDecisionResult,
  SyntheticPolicyFixture,
  SyntheticPolicyEvaluation,
} from "../domain/contracts.js";
import {
  assessSyntheticEvidenceIntegrity,
  type SyntheticEvidenceIntegrity,
} from "../domain/evidence-integrity.js";

export const SYNTHETIC_ASSESSMENT_PROVIDER = Symbol(
  "SYNTHETIC_ASSESSMENT_PROVIDER",
);
export const SYNTHETIC_POLICY_FIXTURE_SOURCE = Symbol(
  "SYNTHETIC_POLICY_FIXTURE_SOURCE",
);
export const SYNTHETIC_ASSESSMENT_TIMEOUT_MS = Symbol(
  "SYNTHETIC_ASSESSMENT_TIMEOUT_MS",
);

export interface SyntheticAssessmentProvider {
  assess(
    input: SyntheticAssessmentRequest,
    signal?: AbortSignal,
  ): Promise<unknown>;
}

export interface SyntheticPolicyFixtureSource {
  list(): Promise<readonly unknown[]>;
}

export class UnavailableAssessmentProvider implements SyntheticAssessmentProvider {
  async assess(
    input: SyntheticAssessmentRequest,
  ): Promise<AssessmentProviderResult> {
    return unavailableAssessment(input, "UNAVAILABLE");
  }
}

export class EmptySyntheticPolicyFixtureSource implements SyntheticPolicyFixtureSource {
  async list(): Promise<readonly unknown[]> {
    return [];
  }
}

function parseRequest(input: unknown): SyntheticDecisionRequest {
  if (Buffer.byteLength(JSON.stringify(input), "utf8") > 16_384) {
    throw new Error(
      "Synthetic decision request exceeds the bounded input size",
    );
  }
  const result = syntheticDecisionRequestSchema.safeParse(input);
  if (!result.success) {
    throw new Error(
      `Synthetic decision request is invalid: ${result.error.issues.map((issue) => issue.path.join(".")).join(",")}`,
    );
  }
  return result.data;
}

function unavailableAssessment(
  request: SyntheticAssessmentRequest,
  status: "UNAVAILABLE" | "FAILED" | "TIMEOUT",
): AssessmentProviderResult {
  return {
    status,
    providerRef: `synthetic:provider:${status.toLowerCase()}`,
    providerVersion: "0.0.0",
    ruleVersion: "synthetic:rules:unavailable:v1",
    provenance: {
      subjectRevision: request.subject.revision,
      sourceRef: request.source.localId,
      sourceRevision: request.source.revision,
      contextRefs: request.contexts.map((context) => context.localId),
    },
    completeness: "UNAVAILABLE",
    uncertainty: "PRESENT",
  };
}

function stableId(value: unknown): string {
  return createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex")
    .slice(0, 32);
}

function traceEntry(
  step:
    | "INPUT_VALIDATED"
    | "CONTEXT_CHECKED"
    | "ASSESSMENT_REQUESTED"
    | "ASSESSMENT_ACCEPTED"
    | "POLICY_SCOPE_CHECKED"
    | "POLICY_RULE_EVALUATED"
    | "POLICY_CONFLICT_FOUND"
    | "POLICY_BOUND"
    | "OUTCOME_RECORDED",
  result: string,
  reference?: string,
) {
  return { step, result, ...(reference ? { reference } : {}) };
}

@Injectable()
export class SyntheticDecisionPipeline {
  constructor(
    @Inject(SYNTHETIC_ASSESSMENT_PROVIDER)
    private readonly assessmentProvider: SyntheticAssessmentProvider,
    @Inject(SYNTHETIC_POLICY_FIXTURE_SOURCE)
    private readonly policyFixtures: SyntheticPolicyFixtureSource,
    @Optional()
    @Inject(SYNTHETIC_ASSESSMENT_TIMEOUT_MS)
    private readonly assessmentTimeoutMs = 1_000,
  ) {
    if (!Number.isInteger(assessmentTimeoutMs) || assessmentTimeoutMs < 1) {
      throw new Error("Assessment timeout must be a positive integer");
    }
  }

  async execute(input: unknown): Promise<SyntheticDecisionResult> {
    const request = parseRequest(input);
    const trace = [traceEntry("INPUT_VALIDATED", "VALID")];
    let outcome: SyntheticDecisionResult["outcome"];
    let assessment: AssessmentProviderResult | null = null;
    let selectedPolicy: SyntheticPolicyFixture | undefined;
    let evaluatedPolicies: SyntheticPolicyFixture[] = [];
    let policyEvaluation: SyntheticPolicyEvaluation = {
      outcome: "NOT_EVALUATED",
      rules: [],
    };
    const evidenceIntegrity: SyntheticEvidenceIntegrity =
      request.evidenceObservations === undefined
        ? {
            status: "NOT_ASSESSED",
            evidenceKeys: [],
            reasons: [],
            scope: "REFERENCE_INTEGRITY_ONLY",
          }
        : assessSyntheticEvidenceIntegrity(request.evidenceObservations, {
            sourceRef: request.assessment.source.localId,
            revision: request.assessment.source.revision,
          });

    if (request.assessment.contextState !== "COMPLETE") {
      outcome =
        request.assessment.contextState === "DENIED"
          ? "CONTEXT_DENIED"
          : request.assessment.contextState === "UNAVAILABLE"
            ? "CONTEXT_UNAVAILABLE"
            : request.assessment.contextState === "STALE"
              ? "STALE_SOURCE_REVISION"
              : request.assessment.contextState === "UNSUPPORTED"
                ? "CONTEXT_UNSUPPORTED"
                : "INCOMPLETE_CONTEXT";
      trace.push(
        traceEntry("CONTEXT_CHECKED", request.assessment.contextState),
      );
    } else if (
      request.evidenceObservations !== undefined &&
      evidenceIntegrity.status !== "VALIDATED_REFERENCES"
    ) {
      outcome =
        evidenceIntegrity.status === "STALE_REFERENCES"
          ? "EVIDENCE_STALE"
          : evidenceIntegrity.status === "UNAVAILABLE_REFERENCES"
            ? "EVIDENCE_UNAVAILABLE"
            : evidenceIntegrity.status === "CONFLICTING_REFERENCES"
              ? "EVIDENCE_CONFLICT"
              : "EVIDENCE_INSUFFICIENT";
      trace.push(traceEntry("CONTEXT_CHECKED", "COMPLETE"));
    } else {
      trace.push(traceEntry("CONTEXT_CHECKED", "COMPLETE"));
      trace.push(
        traceEntry(
          "ASSESSMENT_REQUESTED",
          "SYNTHETIC_ONLY",
          request.assessment.assessmentId,
        ),
      );
      let providerValue: unknown;
      const controller = new AbortController();
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      try {
        providerValue = await Promise.race([
          this.assessmentProvider.assess(request.assessment, controller.signal),
          new Promise<never>((_, reject) => {
            timeoutHandle = setTimeout(() => {
              controller.abort();
              reject(new Error("Synthetic assessment timed out"));
            }, this.assessmentTimeoutMs);
          }),
        ]);
      } catch {
        providerValue = unavailableAssessment(
          request.assessment,
          controller.signal.aborted ? "TIMEOUT" : "FAILED",
        );
      } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
      }
      const parsedProvider =
        assessmentProviderResultSchema.safeParse(providerValue);
      if (!parsedProvider.success) {
        assessment = unavailableAssessment(request.assessment, "UNAVAILABLE");
      } else {
        assessment = parsedProvider.data;
      }

      if (assessment.status === "TIMEOUT") {
        outcome = "ASSESSMENT_TIMEOUT";
      } else if (assessment.status === "UNSUPPORTED") {
        outcome = "UNSUPPORTED_INPUT";
      } else if (assessment.status === "UNAVAILABLE") {
        outcome = "ASSESSMENT_UNAVAILABLE";
      } else if (assessment.status === "FAILED") {
        outcome = "ASSESSMENT_FAILED";
      } else if (
        assessment.provenance.subjectRevision !==
          request.assessment.subject.revision ||
        assessment.provenance.sourceRef !== request.assessment.source.localId ||
        assessment.provenance.sourceRevision !==
          request.assessment.source.revision ||
        JSON.stringify(assessment.provenance.contextRefs) !==
          JSON.stringify(
            request.assessment.contexts.map((item) => item.localId),
          )
      ) {
        outcome = "CONTEXT_PROVENANCE_MISMATCH";
      } else if (assessment.completeness !== "COMPLETE") {
        outcome = "INCOMPLETE_CONTEXT";
      } else if (assessment.uncertainty !== "NONE") {
        outcome = "INSUFFICIENT_EVIDENCE";
      } else {
        const contract = assessment.assessment;
        if (
          contract.assessmentId !== request.assessment.assessmentId ||
          contract.subject.sourceSystem !==
            request.assessment.subject.sourceSystem ||
          contract.subject.kind !== request.assessment.subject.kind ||
          contract.subject.localId !== request.assessment.subject.localId ||
          contract.subject.revision !== request.assessment.subject.revision
        ) {
          outcome = "STALE_SOURCE_REVISION";
        } else if (
          contract.findings.some(
            (finding) =>
              finding.source.sourceSystem !==
                request.assessment.source.sourceSystem ||
              finding.source.recordType !==
                request.assessment.source.recordType ||
              finding.source.localId !== request.assessment.source.localId ||
              finding.source.revision !== request.assessment.source.revision,
          )
        ) {
          outcome = "STALE_SOURCE_REVISION";
        } else if (
          JSON.stringify(contract.contexts) !==
          JSON.stringify(request.assessment.contexts)
        ) {
          outcome = "CONTEXT_PROVENANCE_MISMATCH";
        } else if (contract.status === "UNAVAILABLE") {
          outcome = "ASSESSMENT_UNAVAILABLE";
        } else if (contract.status === "FAILED") {
          outcome = "ASSESSMENT_FAILED";
        } else if (
          contract.status !== "COMPLETE" ||
          assessment.completeness !== "COMPLETE"
        ) {
          outcome = "INCOMPLETE_CONTEXT";
        } else if (
          contract.findings.some(
            (finding) => finding.outcome === "INDETERMINATE",
          )
        ) {
          outcome = "INSUFFICIENT_EVIDENCE";
        } else {
          trace.push(
            traceEntry(
              "ASSESSMENT_ACCEPTED",
              "COMPLETE",
              contract.assessmentId,
            ),
          );
          try {
            const fixtures = await this.policyFixtures.list();
            const parsedFixtures =
              syntheticPolicyFixturesSchema.parse(fixtures);
            const requestedVersions = parsedFixtures.filter(
              (fixture) => fixture.policyId === request.policyBinding.policyId,
            );
            if (
              requestedVersions.length > 0 &&
              requestedVersions.every(
                (fixture) => fixture.version !== request.policyBinding.version,
              )
            ) {
              outcome = "STALE_POLICY_VERSION";
              policyEvaluation = {
                outcome: "STALE_POLICY_VERSION",
                rules: [],
              };
            } else {
              const plan = planPolicyPrecedence(
                contextForSubject(request.assessment.subject, "test"),
                parsedFixtures.map((fixture): PolicyCandidate => ({
                  ...fixture,
                  // Preview semantics only; TEST_ONLY fixtures are not activated policies.
                  status: "ACTIVE",
                })),
              );
              trace.push(
                traceEntry(
                  "POLICY_SCOPE_CHECKED",
                  `APPLICABLE_COUNT_${plan.ordered.length}`,
                ),
              );
              if (plan.ordered.length === 0) {
                outcome = "NO_APPLICABLE_POLICY";
                policyEvaluation = {
                  outcome: "NO_APPLICABLE_POLICY",
                  rules: [],
                };
                evaluatedPolicies = [];
              } else if (plan.equalPrecedenceGroups.length > 0) {
                outcome = "POLICY_CONFLICT";
                policyEvaluation = { outcome: "CONFLICT", rules: [] };
                evaluatedPolicies = plan.ordered.map((candidate) =>
                  parsedFixtures.find(
                    (fixture) =>
                      fixture.policyId === candidate.policyId &&
                      fixture.version === candidate.version,
                  )!,
                );
                trace.push(
                  traceEntry("POLICY_CONFLICT_FOUND", "EXPLICIT_CONFLICT"),
                );
              } else {
                evaluatedPolicies = plan.ordered.map((candidate) =>
                  parsedFixtures.find(
                    (fixture) =>
                      fixture.policyId === candidate.policyId &&
                      fixture.version === candidate.version,
                  )!,
                );
                const bound = evaluatedPolicies.find(
                  (fixture) =>
                    fixture.policyId === request.policyBinding.policyId &&
                    fixture.policyKey === request.policyBinding.policyKey &&
                    fixture.version === request.policyBinding.version,
                );
                if (!bound) {
                  outcome = "POLICY_BINDING_MISMATCH";
                  policyEvaluation = {
                    outcome: "POLICY_BINDING_MISMATCH",
                    rules: [],
                  };
                } else {
                  selectedPolicy = bound;
                  trace.push(
                    traceEntry(
                      "POLICY_BOUND",
                      `TEST_ONLY_${evaluatedPolicies.length}_FIXTURES`,
                      `${bound.policyId}:v${bound.version}`,
                    ),
                  );
                  const evaluations: Array<
                    | "MATCH"
                    | "NO_MATCH"
                    | "INSUFFICIENT_CONTEXT"
                    | "UNSUPPORTED_RULE"
                    | "EVALUATION_ERROR"
                  > = evaluatedPolicies.map((fixture) => {
                    let result:
                      | "MATCH"
                      | "NO_MATCH"
                      | "INSUFFICIENT_CONTEXT"
                      | "UNSUPPORTED_RULE"
                      | "EVALUATION_ERROR";
                    try {
                      if (fixture.rule.type !== "FINDING_OUTCOME") {
                        result = "UNSUPPORTED_RULE";
                      } else {
                        const finding = contract.findings.find(
                          (candidate) =>
                            candidate.categoryId === fixture.rule.categoryId,
                        );
                        result =
                          !finding || finding.outcome === "INDETERMINATE"
                            ? "INSUFFICIENT_CONTEXT"
                            : finding.outcome === fixture.rule.expectedOutcome
                              ? "MATCH"
                              : "NO_MATCH";
                      }
                    } catch {
                      result = "EVALUATION_ERROR";
                    }
                    trace.push(
                      traceEntry(
                        "POLICY_RULE_EVALUATED",
                        result,
                        `${fixture.policyId}:v${fixture.version}`,
                      ),
                    );
                    return result;
                  });
                  outcome = evaluations.includes("EVALUATION_ERROR")
                    ? "EVALUATION_ERROR"
                    : evaluations.includes("UNSUPPORTED_RULE")
                      ? "UNSUPPORTED_RULE"
                      : evaluations.includes("MATCH")
                        ? "REVIEW_REQUIRED"
                        : evaluations.includes("INSUFFICIENT_CONTEXT")
                          ? "INSUFFICIENT_EVIDENCE"
                          : "NO_MATCH";
                  const rules = evaluatedPolicies.map((fixture, index) => ({
                    policyId: fixture.policyId,
                    version: fixture.version,
                    outcome: evaluations[index]!,
                  }));
                  const evaluationOutcome = evaluations.includes(
                    "EVALUATION_ERROR",
                  )
                    ? "EVALUATION_ERROR"
                    : evaluations.includes("UNSUPPORTED_RULE")
                      ? "UNSUPPORTED_RULE"
                      : evaluations.includes("MATCH")
                        ? "MATCH"
                        : evaluations.includes("INSUFFICIENT_CONTEXT")
                          ? "INSUFFICIENT_CONTEXT"
                          : "NO_MATCH";
                  policyEvaluation = { outcome: evaluationOutcome, rules };
                }
              }
            }
          } catch (error) {
            selectedPolicy = undefined;
            outcome =
              error instanceof ZodError
                ? "EVALUATION_ERROR"
                : "POLICY_UNAVAILABLE";
            policyEvaluation = {
              outcome:
                error instanceof ZodError
                  ? "EVALUATION_ERROR"
                  : "POLICY_UNAVAILABLE",
              rules: [],
            };
            trace.push(
              traceEntry(
                "POLICY_SCOPE_CHECKED",
                error instanceof ZodError ? "INVALID_FIXTURE" : "UNAVAILABLE",
              ),
            );
          }
        }
      }
    }

    trace.push(traceEntry("OUTCOME_RECORDED", outcome!));
    const policyBindings = evaluatedPolicies.map((fixture) => ({
      policyId: fixture.policyId,
      policyKey: fixture.policyKey,
      version: fixture.version,
    }));
    const policySnapshotFingerprint = `synthetic:policy-snapshot:${stableId(evaluatedPolicies)}`;
    const decisionId = `synthetic:decision:${stableId({ request, outcome, assessment, policySnapshotFingerprint, policyEvaluation, trace })}`;
    return syntheticDecisionResultSchema.parse({
      recordType: "DECISION",
      decisionId,
      requestRef: request.requestRef,
      outcome: outcome!,
      subject: request.assessment.subject,
      source: request.assessment.source,
      assessmentId: request.assessment.assessmentId,
      policyBinding: selectedPolicy
        ? {
            policyId: selectedPolicy.policyId,
            policyKey: selectedPolicy.policyKey,
            version: selectedPolicy.version,
          }
        : request.policyBinding,
      policyBindings,
      policyEvaluation,
      evidenceIntegrity,
      provenance: {
        requestRef: request.requestRef,
        subjectRevision: request.assessment.subject.revision,
        sourceRevision: request.assessment.source.revision,
        assessmentId: request.assessment.assessmentId,
        policyId: selectedPolicy?.policyId ?? request.policyBinding.policyId,
        policyVersion: selectedPolicy?.version ?? request.policyBinding.version,
        policySnapshotFingerprint,
        authorityScopeRef:
          request.authorityScopeRef ?? "synthetic:scope:unbound",
        contextStatus:
          request.assessment.contextState === "COMPLETE"
            ? "AVAILABLE"
            : request.assessment.contextState,
      },
      assessment,
      trace,
      syntheticOnly: true,
    });
  }
}
