import type {
  ModerationSubject,
  SourceSystemId,
  SubjectKind,
} from "../../domain-contracts/domain/contracts.js";
import type {
  PolicyLayer,
  PolicyLifecycleStatus,
  PolicyScope,
} from "./policy.js";

export interface PolicyContext {
  readonly serviceId: SourceSystemId;
  readonly subjectKind: SubjectKind;
  readonly environment?: string;
}

export interface PolicyCandidate {
  readonly policyId: string;
  readonly policyKey: string;
  readonly version: number;
  readonly layer: PolicyLayer;
  readonly priority: number;
  readonly scope: PolicyScope;
  readonly status: PolicyLifecycleStatus;
}

export interface PolicyPrecedencePlan {
  /** Ordered metadata only; this function never evaluates policy content. */
  readonly ordered: readonly PolicyCandidate[];
  /** Equal-ranked groups remain unresolved and must not be treated as a winner. */
  readonly equalPrecedenceGroups: readonly (readonly string[])[];
}

const layerRank: Record<PolicyLayer, number> = {
  L0_PLATFORM: 0,
  L1_CONTEXTUAL_PLATFORM: 1,
  L2_DOMAIN_GOVERNANCE: 2,
};

export function policyAppliesToContext(
  scope: PolicyScope,
  context: PolicyContext,
): boolean {
  if (scope.serviceId && scope.serviceId !== context.serviceId) return false;
  if (scope.subjectKinds && !scope.subjectKinds.includes(context.subjectKind)) {
    return false;
  }
  if (scope.environment && scope.environment !== context.environment)
    return false;
  return true;
}

export function contextForSubject(
  subject: ModerationSubject,
  environment?: string,
): PolicyContext {
  return {
    serviceId: subject.sourceSystem,
    subjectKind: subject.kind,
    ...(environment ? { environment } : {}),
  };
}

export function planPolicyPrecedence(
  context: PolicyContext,
  candidates: readonly PolicyCandidate[],
): PolicyPrecedencePlan {
  const ordered = candidates
    .filter(
      (candidate) =>
        candidate.status === "ACTIVE" &&
        policyAppliesToContext(candidate.scope, context),
    )
    .sort(
      (left, right) =>
        layerRank[left.layer] - layerRank[right.layer] ||
        right.priority - left.priority ||
        left.policyKey.localeCompare(right.policyKey) ||
        left.version - right.version,
    );

  const groups = new Map<string, string[]>();
  for (const candidate of ordered) {
    const rank = `${candidate.layer}:${candidate.priority}`;
    const group = groups.get(rank) ?? [];
    group.push(candidate.policyId);
    groups.set(rank, group);
  }

  const equalPrecedenceGroups = [...groups.values()]
    .filter((group) => group.length > 1)
    .map((group) =>
      [...group].sort((left, right) => left.localeCompare(right)),
    );

  return { ordered, equalPrecedenceGroups };
}
