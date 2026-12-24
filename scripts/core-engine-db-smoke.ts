import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module.js";
import { validateEnvironment } from "../src/config/environment.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import { SyntheticShadowService } from "../src/modules/shadow/application/synthetic-shadow.service.js";
import { ServiceIdentityService } from "../src/modules/service-auth/service-identity.js";
import { SyntheticDecisionWorkflowService } from "../src/modules/decisioning/application/synthetic-decision-workflow.service.js";
import {
  SYNTHETIC_ASSESSMENT_PROVIDER,
  SYNTHETIC_ASSESSMENT_TIMEOUT_MS,
  SYNTHETIC_POLICY_FIXTURE_SOURCE,
} from "../src/modules/decisioning/application/decision-pipeline.js";
import { SYNTHETIC_CONTEXT_SOURCE } from "../src/modules/context/application/synthetic-context-access.js";
import { TestOnlyDeterministicAssessmentProvider } from "../src/modules/decisioning/infrastructure/test-only-deterministic-assessment.provider.js";
import { LocalSyntheticPolicyFixtureSource } from "../src/modules/decisioning/infrastructure/local-synthetic-policy-fixture.js";
import {
  DecisionIdempotencyConflictError,
  DecisionRevisionConflictError,
} from "../src/modules/decisioning/application/decision.repository.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

const url = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
const config = validateEnvironment({
  NODE_ENV: "test",
  DATABASE_URL: url,
  SYNTHETIC_CASES_ENABLED: "true",
  SYNTHETIC_WORKFLOW_ENABLED: "true",
  LOCAL_SYNTHETIC_ADMIN_TOKEN: "synthetic-local-test-token-000000000000",
  SERVICE_AUTH_PUBLIC_KEY_PEM: keys.publicKey
    .export({ type: "spki", format: "pem" })
    .toString(),
  SERVICE_AUTH_ISSUER: "synthetic-core-test",
  SERVICE_AUTH_AUDIENCE: "moderation-local",
  SERVICE_AUTH_GRANTS_JSON: JSON.stringify([
    {
      subject: "community-test",
      operations: ["PROCESS_COMMUNITY_REPORT"],
      sources: ["community-service"],
    },
  ]),
});
let providerMode = "NORMAL";
let contextMode = "NORMAL";
let policyMode = "NORMAL";
let policyVersion = 3;
let sourceReads = 0;
const provider = new TestOnlyDeterministicAssessmentProvider();
const fixtures = new LocalSyntheticPolicyFixtureSource();
const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(ConfigService)
  .useValue(new ConfigService(config))
  .overrideProvider(SYNTHETIC_ASSESSMENT_TIMEOUT_MS)
  .useValue(30)
  .overrideProvider(SYNTHETIC_ASSESSMENT_PROVIDER)
  .useValue({
    async assess(
      input: Parameters<typeof provider.assess>[0],
      signal: AbortSignal,
    ) {
      if (providerMode === "TIMEOUT") return new Promise(() => {});
      const result = await provider.assess(
        {
          ...input,
          fixture:
            providerMode === "NORMAL" ||
            providerMode === "STALE" ||
            providerMode === "STALE_ID"
              ? input.fixture
              : (providerMode as typeof input.fixture),
        },
        signal,
      );
      if (providerMode === "STALE")
        result.provenance.sourceRevision = "synthetic:revision:older";
      if (providerMode === "STALE_ID" && result.status === "AVAILABLE")
        result.assessment.assessmentId = "synthetic:assessment:foreign";
      return result;
    },
  })
  .overrideProvider(SYNTHETIC_CONTEXT_SOURCE)
  .useValue({
    async read(input: {
      subjectRef: string;
      sourceRef: string;
      expectedRevision: string;
    }) {
      sourceReads++;
      if (contextMode === "UNAVAILABLE") return { status: "UNAVAILABLE" };
      if (contextMode === "UNSUPPORTED") return { status: "UNSUPPORTED" };
      if (contextMode === "STALE")
        return {
          status: "AVAILABLE",
          revision: "synthetic:revision:older",
          fields: {},
        };
      return {
        status: "AVAILABLE",
        revision: input.expectedRevision,
        fields: {
          subjectRef: input.subjectRef,
          sourceRef: input.sourceRef,
          ...(contextMode === "INCOMPLETE"
            ? {}
            : { revision: input.expectedRevision }),
        },
      };
    },
  })
  .overrideProvider(SYNTHETIC_POLICY_FIXTURE_SOURCE)
  .useValue({
    async list() {
      const first = (await fixtures.list())[0]!;
      const current = { ...first, version: policyVersion };
      return policyMode === "CONFLICT"
        ? [
            current,
            {
              ...current,
              policyId: "synthetic:policy:conflict",
              policyKey: "synthetic.test.conflict",
            },
          ]
        : [current];
    },
  })
  .compile();
await moduleRef.init();
const prisma = moduleRef.get(PrismaService);
const workflow = moduleRef.get(SyntheticDecisionWorkflowService);
const identity = moduleRef.get(ServiceIdentityService);
const now = Math.floor(Date.now() / 1000);
const encode = (v: unknown) =>
  Buffer.from(JSON.stringify(v)).toString("base64url");
const signed =
  encode({ alg: "RS256", typ: "JWT" }) +
  "." +
  encode({
    iss: "synthetic-core-test",
    aud: "moderation-local",
    sub: "community-test",
    iat: now,
    exp: now + 120,
  });
const credential =
  signed +
  "." +
  sign("RSA-SHA256", Buffer.from(signed), keys.privateKey).toString(
    "base64url",
  );
const actor = identity.authenticate("Bearer " + credential)?.actorRef;
assert.ok(actor);
const token = randomUUID();
function request(suffix: string) {
  const subject = "synthetic:community:" + token + "-" + suffix;
  const source = "synthetic:report:" + token + "-" + suffix;
  const revision = "synthetic:revision:1";
  return {
    contractVersion: "1.0",
    requestRef: "synthetic:request:" + token + "-" + suffix,
    idempotencyKey: "synthetic:idem:" + token + "-" + suffix,
    assessment: {
      contractVersion: "1.0",
      assessmentId: "synthetic:assessment:" + token + "-" + suffix,
      subject: {
        sourceSystem: "synthetic-test",
        kind: "COLLECTIVE_ENTITY",
        localId: subject,
        revision,
      },
      source: {
        sourceSystem: "synthetic-test",
        recordType: "synthetic:report:v1",
        localId: source,
        revision,
      },
      fixture: "FINDING_PRESENT",
    },
    policyBinding: {
      policyId: "synthetic:policy:vertical-slice",
      policyKey: "synthetic.test.vertical-slice",
      version: policyVersion,
    },
    contextRequest: {
      contractVersion: "1.0",
      requestRef: "synthetic:context:" + token + "-" + suffix,
      purpose: "SYNTHETIC_CASE_REVIEW",
      sourceSystem: "synthetic-test",
      subjectRef: subject,
      sourceRef: source,
      expectedRevision: revision,
      requestedFields: ["subjectRef", "sourceRef", "revision"],
    },
  };
}
try {
  const db = await prisma.$queryRaw<
    Array<{ name: string; role: string }>
  >`SELECT current_database() AS name, current_user AS role`;
  assert.equal(db[0]?.name, new URL(url).pathname.slice(1));
  assert.equal(db[0]?.role, "moderation_app");
  const original = request("original");
  const [first, concurrent] = await Promise.all([
    workflow.execute(original, actor),
    workflow.execute(original, actor),
  ]);
  assert.equal(
    first.stored.decision.decisionId,
    concurrent.stored.decision.decisionId,
  );
  assert.equal(first.evaluation.outcome, "REVIEW_REQUIRED");
  const shadow = moduleRef.get(SyntheticShadowService);
  const shadowRequest = {
    decisionId: first.stored.decision.decisionId,
    proposedAction: "SYNTHETIC_REVIEW_QUEUE",
  };
  const proposals = await Promise.all([
    shadow.record(shadowRequest),
    shadow.record(shadowRequest),
  ]);
  assert.deepEqual(proposals[0], proposals[1]);
  assert.equal(proposals[0].dispatchStatus, "NOT_DISPATCHED");
  assert.equal(
    await prisma.syntheticShadowProposal.count({
      where: { decisionId: shadowRequest.decisionId },
    }),
    1,
  );
  await assert.rejects(
    shadow.record({ ...shadowRequest, proposedAction: "NO_DOMAIN_CHANGE" }),
  );
  await assert.rejects(shadow.record({ ...shadowRequest, dispatch: true }));
  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_shadow_proposal SET proposed_action = 'NO_DOMAIN_CHANGE' WHERE decision_id = ${shadowRequest.decisionId}`,
  );
  assert.equal(first.stored.assessment.findings.length, 1);
  const finding = first.stored.assessment.findings[0]!;
  assert.equal(finding.recordType, "FINDING");
  assert.equal(finding.sourceRef, original.assessment.source.localId);
  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_finding_record SET outcome = 'ABSENT' WHERE assessment_id = ${finding.assessmentId}`,
  );
  assert.equal(
    (await workflow.execute(original, actor)).stored.decision.decisionId,
    first.stored.decision.decisionId,
  );
  await assert.rejects(
    workflow.execute(
      {
        ...original,
        assessment: { ...original.assessment, fixture: "FINDING_ABSENT" },
      },
      actor,
    ),
    DecisionIdempotencyConflictError,
  );
  const reads = sourceReads;
  await assert.rejects(
    workflow.execute(original, "synthetic:actor:ungranted"),
    /access denied/i,
  );
  assert.equal(sourceReads, reads);
  const scenarios = [
    ["TIMEOUT", "ASSESSMENT_TIMEOUT"],
    ["UNAVAILABLE", "ASSESSMENT_UNAVAILABLE"],
    ["FAILED", "ASSESSMENT_FAILED"],
    ["UNSUPPORTED", "UNSUPPORTED_INPUT"],
    ["UNCERTAIN", "INSUFFICIENT_EVIDENCE"],
    ["STALE", "CONTEXT_PROVENANCE_MISMATCH"],
    ["STALE_ID", "STALE_SOURCE_REVISION"],
  ];
  for (const [mode, expected] of scenarios) {
    providerMode = mode!;
    const result = await workflow.execute(
      request("provider-" + mode!.toLowerCase()),
      actor,
    );
    assert.equal(result.evaluation.outcome, expected);
    assert.equal(result.stored.decision.outcome, expected);
    if (mode === "STALE" || mode === "STALE_ID")
      assert.equal(result.stored.assessment.findings.length, 0);
  }
  providerMode = "NORMAL";
  for (const [mode, expected] of [
    ["UNAVAILABLE", "CONTEXT_UNAVAILABLE"],
    ["STALE", "STALE_SOURCE_REVISION"],
    ["INCOMPLETE", "INCOMPLETE_CONTEXT"],
    ["UNSUPPORTED", "CONTEXT_UNSUPPORTED"],
  ]) {
    contextMode = mode!;
    assert.equal(
      (await workflow.execute(request("context-" + mode!.toLowerCase()), actor))
        .evaluation.outcome,
      expected,
    );
  }
  contextMode = "NORMAL";
  for (const [mode, expected] of [
    ["MISSING", "EVIDENCE_INSUFFICIENT"],
    ["INCOMPLETE", "EVIDENCE_INSUFFICIENT"],
    ["STALE", "EVIDENCE_STALE"],
    ["UNAVAILABLE", "EVIDENCE_UNAVAILABLE"],
    ["CONFLICTING", "EVIDENCE_CONFLICT"],
    ["WRONG_SOURCE", "EVIDENCE_CONFLICT"],
  ]) {
    const input = request("evidence-" + mode!.toLowerCase());
    const evidenceObservations =
      mode === "MISSING"
        ? []
        : [
            {
              evidenceKey:
                "synthetic:evidence:" + token + "-" + mode!.toLowerCase(),
              sourceRef:
                mode === "WRONG_SOURCE"
                  ? "synthetic:report:other"
                  : input.assessment.source.localId,
              expectedRevision: "synthetic:revision:1",
              ...(mode === "INCOMPLETE"
                ? {}
                : {
                    observedRevision:
                      mode === "STALE"
                        ? "synthetic:revision:older"
                        : "synthetic:revision:1",
                  }),
              availability: mode === "WRONG_SOURCE" ? "AVAILABLE" : mode,
            },
          ];
    const result = await workflow.execute(
      { ...input, evidenceObservations },
      actor,
    );
    assert.equal(result.stored.decision.outcome, expected);
    assert.notEqual(result.stored.decision.outcome, "REVIEW_REQUIRED");
  }
  policyMode = "CONFLICT";
  assert.equal(
    (await workflow.execute(request("conflict"), actor)).evaluation.outcome,
    "POLICY_CONFLICT",
  );
  policyMode = "NORMAL";
  const corrected = {
    ...original,
    requestRef: "synthetic:request:" + token + "-correction",
    idempotencyKey: "synthetic:idem:" + token + "-correction",
    assessment: {
      ...original.assessment,
      assessmentId: "synthetic:assessment:" + token + "-correction",
    },
    policyBinding: { ...original.policyBinding, version: 4 },
    supersedesDecisionId: first.stored.decision.decisionId,
  };
  policyVersion = 4;
  const correction = await workflow.execute(corrected, actor);
  assert.equal(
    correction.stored.decision.supersedesDecisionId,
    first.stored.decision.decisionId,
  );
  assert.equal(correction.stored.decision.policyVersion, 4);
  const stale = {
    ...corrected,
    requestRef: "synthetic:request:" + token + "-stale",
    idempotencyKey: "synthetic:idem:" + token + "-stale",
    assessment: {
      ...corrected.assessment,
      source: {
        ...corrected.assessment.source,
        revision: "synthetic:revision:older",
      },
    },
    contextRequest: {
      ...corrected.contextRequest,
      expectedRevision: "synthetic:revision:older",
    },
  };
  await assert.rejects(
    workflow.execute(stale, actor),
    DecisionRevisionConflictError,
  );
  const fork = {
    ...corrected,
    requestRef: "synthetic:request:" + token + "-fork",
    idempotencyKey: "synthetic:idem:" + token + "-fork",
    assessment: {
      ...corrected.assessment,
      assessmentId: "synthetic:assessment:" + token + "-fork",
    },
  };
  await assert.rejects(
    workflow.execute(fork, actor),
    DecisionRevisionConflictError,
  );
  const history = await workflow.history(
    actor,
    original.assessment.subject.localId,
  );
  assert.equal(history.decisions.length, 2);
  assert.ok(
    history.auditEvents.some((e) => e.eventType === "DECISION_SUPERSEDED"),
  );
  await prisma.$disconnect();
  await prisma.$connect();
  assert.equal(
    (await workflow.execute(original, actor)).stored.decision.decisionId,
    first.stored.decision.decisionId,
  );
  console.log(
    "Core synthetic decision DB smoke passed: concurrent replay, denial, provider/context failures, conflict, versioned correction, stale/fork rejection and reconnect.",
  );
} finally {
  await moduleRef.close();
}
