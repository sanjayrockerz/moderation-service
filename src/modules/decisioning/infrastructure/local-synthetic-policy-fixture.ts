import type { SyntheticPolicyFixtureSource } from "../application/decision-pipeline.js";
import type { SyntheticPolicyFixture } from "../domain/contracts.js";

/** Inert fixture, never stored or activated as production policy. */
export class LocalSyntheticPolicyFixtureSource implements SyntheticPolicyFixtureSource {
  async list(): Promise<readonly SyntheticPolicyFixture[]> {
    return [
      {
        policyId: "synthetic:policy:vertical-slice",
        policyKey: "synthetic.test.vertical-slice",
        version: 3,
        layer: "L1_CONTEXTUAL_PLATFORM",
        priority: 10,
        scope: {
          serviceId: "synthetic-test",
          subjectKinds: ["COLLECTIVE_ENTITY"],
          environment: "test",
        },
        fixtureStatus: "TEST_ONLY",
        rule: {
          type: "FINDING_OUTCOME",
          categoryId: "synthetic:test:fixture-finding",
          expectedOutcome: "PRESENT",
        },
      },
      {
        policyId: "synthetic:policy:source-slice",
        policyKey: "synthetic.test.source-slice",
        version: 1,
        layer: "L1_CONTEXTUAL_PLATFORM",
        priority: 10,
        scope: {
          serviceId: "synthetic-test",
          subjectKinds: ["CONTENT"],
          environment: "test",
        },
        fixtureStatus: "TEST_ONLY",
        rule: {
          type: "FINDING_OUTCOME",
          categoryId: "synthetic:test:fixture-finding",
          expectedOutcome: "PRESENT",
        },
      },
    ];
  }
}
