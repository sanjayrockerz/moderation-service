import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import {
  BadRequestException,
  Body,
  CanActivate,
  ConflictException,
  Controller,
  ExecutionContext,
  Get,
  Inject,
  Injectable,
  Module,
  Post,
  Param,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { Test } from "@nestjs/testing";
import { AppModule } from "../src/app.module.js";
import { PrismaService } from "../src/infrastructure/database/prisma.service.js";
import {
  CASE_AUTHORIZATION,
  CASE_FOUNDATION_GATE,
  CASE_REPOSITORY,
  LocalSyntheticCaseAuthorization,
} from "../src/modules/cases/application/case-authorization.port.js";
import type {
  CaseRepository,
  CaseUnitOfWork,
} from "../src/modules/cases/application/case.repository.js";
import { CaseManagementService } from "../src/modules/cases/application/case-management.service.js";
import { CasesModule } from "../src/modules/cases/cases.module.js";
import { CaseConflictError } from "../src/modules/cases/domain/case.js";
import type {
  SyntheticCaseCreate,
  SyntheticCaseKey,
  SyntheticEvidenceReference,
} from "../src/modules/cases/domain/case.js";
import { COMMUNITY_REPORT_INBOX } from "../src/modules/cases/application/community-report-inbox.port.js";
import { TestOnlyInMemoryCommunityReportInbox } from "./support/community-report-inbox.js";
import {
  SYNTHETIC_ASSESSMENT_PROVIDER,
  SYNTHETIC_POLICY_FIXTURE_SOURCE,
} from "../src/modules/decisioning/application/decision-pipeline.js";
import { SyntheticDecisionWorkflowService } from "../src/modules/decisioning/application/synthetic-decision-workflow.service.js";
import {
  SYNTHETIC_DECISION_REPOSITORY,
  DecisionIdempotencyConflictError,
} from "../src/modules/decisioning/application/decision.repository.js";
import { TestOnlyInMemorySyntheticDecisionRepository } from "../src/modules/decisioning/infrastructure/test-only-in-memory-decision.repository.js";
import { DecisioningModule } from "../src/modules/decisioning/decisioning.module.js";
import { WorkflowModule } from "../src/modules/workflow/workflow.module.js";
import { SyntheticCommunityDecisionWorkflowService } from "../src/modules/workflow/synthetic-community-decision-workflow.service.js";
import type {
  SyntheticAssessmentProvider,
  SyntheticPolicyFixtureSource,
} from "../src/modules/decisioning/application/decision-pipeline.js";
import {
  SYNTHETIC_CONTEXT_AUTHORIZATION,
  SYNTHETIC_CONTEXT_SOURCE,
} from "../src/modules/context/application/synthetic-context-access.js";
import type {
  SyntheticContextAuthorization,
  SyntheticContextRequest,
  SyntheticContextSource,
} from "../src/modules/context/application/synthetic-context-access.js";
import type {
  SyntheticAssessmentRequest,
  SyntheticPolicyFixture,
} from "../src/modules/decisioning/domain/contracts.js";
import { TestOnlyDeterministicAssessmentProvider } from "../src/modules/decisioning/infrastructure/test-only-deterministic-assessment.provider.js";
import {
  assignIndependentSyntheticReviewer,
  recordSyntheticOwnerReceipt,
  resolveSyntheticAppeal,
  submitSyntheticAppeal,
} from "../src/modules/appeals/domain/synthetic-appeal.js";
import type {
  SyntheticAppeal,
  SyntheticAppealActor,
} from "../src/modules/appeals/domain/synthetic-appeal.js";
import { simulateSyntheticShadow } from "../src/modules/shadow/domain/shadow-simulation.js";
import {
  ENFORCEMENT_EXECUTION_GATE,
  SYNTHETIC_ADAPTER_REGISTRY,
} from "../src/modules/enforcement/application/enforcement-ports.js";
import { requestCorrelationLogger } from "../src/common/request-logging.middleware.js";
import { z } from "zod";

const fixtureInputSchema = z
  .object({
    contractVersion: z.literal("1.0"),
    handoff: z
      .object({
        contractVersion: z.literal("1.0"),
        sourceService: z.literal("community-service"),
        sourceEventType: z.literal("community.report.submitted"),
        sourceVersion: z.literal("1.0"),
        occurredAt: z.iso.datetime(),
        eventRef: z.string().regex(/^synthetic:event:/),
        reportRef: z.string().regex(/^synthetic:community-report:/),
        communityRef: z.string().regex(/^synthetic:community:/),
      })
      .strict(),
    assessmentFixture: z.enum(["FINDING_PRESENT", "FINDING_ABSENT"]),
    appealOutcome: z.enum(["UPHELD", "MODIFIED", "REVERSED", "REMANDED"]),
    evidenceFixture: z
      .enum([
        "AVAILABLE",
        "MISSING",
        "STALE",
        "UNAVAILABLE",
        "CONFLICTING",
        "INCOMPLETE",
      ])
      .default("AVAILABLE"),
  })
  .strict();

type RuntimeRequest = z.infer<typeof fixtureInputSchema>;
type SyntheticRequest = Request & {
  syntheticVerticalActor?: true;
  syntheticVerticalPrincipalRef?: string;
};

class TestBearerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const principalByToken: Record<string, string> = {
      "Bearer synthetic-vertical-slice-test-token":
        "synthetic:actor:local-admin",
      "Bearer synthetic-vertical-slice-denied-token": "synthetic:actor:denied",
    };
    const principalRef = principalByToken[request.headers.authorization ?? ""];
    if (!principalRef) {
      throw new UnauthorizedException();
    }
    (request as SyntheticRequest).syntheticVerticalActor = true;
    (request as SyntheticRequest).syntheticVerticalPrincipalRef = principalRef;
    return true;
  }
}

function actor(
  actorRef: string,
  role: SyntheticAppealActor["role"],
): SyntheticAppealActor {
  return { actorRef, role };
}

class InMemoryCaseRepository implements CaseRepository {
  private readonly records = new Map<
    SyntheticCaseKey,
    Awaited<ReturnType<CaseUnitOfWork["create"]>>
  >();
  private nextId = 1;

  async transaction<T>(work: (unit: CaseUnitOfWork) => Promise<T>): Promise<T> {
    const unsupported = async (): Promise<never> => {
      throw new Error("This vertical-slice memory adapter operation is unused");
    };
    const unit = {
      create: async (
        input: SyntheticCaseCreate,
        writeActor: { actorRef: string },
      ) => {
        const existing = this.records.get(input.caseKey);
        if (existing) {
          if (
            existing.purpose !== input.purpose ||
            JSON.stringify(existing.sourceReferences) !==
              JSON.stringify(input.sourceReferences) ||
            JSON.stringify(existing.subjects) !== JSON.stringify(input.subjects)
          ) {
            throw new CaseConflictError("Synthetic case references conflict");
          }
          const replay = {
            ...existing,
            auditEvents: [
              ...existing.auditEvents,
              this.audit(
                input.caseKey,
                "CASE_CREATE_REPLAY",
                writeActor.actorRef,
              ),
            ],
          };
          this.records.set(input.caseKey, replay);
          return replay;
        }
        const record = {
          id: `synthetic:memory-case:${this.nextId++}`,
          caseKey: input.caseKey,
          status: "OPEN" as const,
          purpose: input.purpose,
          assignedToRef: null,
          revision: 1,
          createdAt: new Date("2026-12-14T00:00:00.000Z"),
          updatedAt: new Date("2026-12-14T00:00:00.000Z"),
          syntheticOnly: true as const,
          subjects: input.subjects,
          sourceReferences: input.sourceReferences,
          evidenceReferences: [],
          auditEvents: [
            this.audit(input.caseKey, "CASE_CREATED", writeActor.actorRef),
          ],
          relations: [],
        };
        this.records.set(input.caseKey, record);
        return record;
      },
      get: async (key: SyntheticCaseKey, writeActor: { actorRef: string }) => {
        const existing = this.records.get(key);
        if (!existing) return null;
        const read = {
          ...existing,
          auditEvents: [
            ...existing.auditEvents,
            this.audit(key, "CASE_READ", writeActor.actorRef),
          ],
        };
        this.records.set(key, read);
        return read;
      },
      associateSubject: unsupported,
      associateSource: unsupported,
      assign: unsupported,
      close: unsupported,
      reopen: unsupported,
      relate: unsupported,
      addEvidenceReference: async (
        key: SyntheticCaseKey,
        reference: SyntheticEvidenceReference,
        writeActor: { actorRef: string },
      ) => {
        const existing = this.records.get(key);
        if (!existing) throw new Error("Synthetic test case is missing");
        const refs = existing.evidenceReferences.some(
          (item) => item.evidenceKey === reference.evidenceKey,
        )
          ? existing.evidenceReferences
          : [...existing.evidenceReferences, reference];
        const updated = {
          ...existing,
          evidenceReferences: refs,
          auditEvents: [
            ...existing.auditEvents,
            this.audit(key, "EVIDENCE_REFERENCE_ADDED", writeActor.actorRef),
          ],
        };
        this.records.set(key, updated);
        return updated;
      },
    } as unknown as CaseUnitOfWork;
    return work(unit);
  }

  async get(caseKey: SyntheticCaseKey) {
    return this.records.get(caseKey) ?? null;
  }

  async recordAuthorizationDenial(): Promise<void> {}

  private audit(
    caseKey: SyntheticCaseKey,
    action:
      | "CASE_CREATED"
      | "CASE_CREATE_REPLAY"
      | "CASE_READ"
      | "EVIDENCE_REFERENCE_ADDED",
    actorRef: string,
  ) {
    return {
      id: `synthetic:memory-audit:${this.nextId++}`,
      caseId: null,
      caseKey,
      action,
      attemptedAction: null,
      referenceKey: null,
      referenceType: null,
      referenceRevision: null,
      actorRef,
      outcome: "ALLOWED" as const,
      occurredAt: new Date("2026-12-14T00:00:00.000Z"),
      syntheticOnly: true as const,
    };
  }
}

const policyFixture: SyntheticPolicyFixture = {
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
};

let contextAuthorizationCalls = 0;
let contextSourceCalls = 0;
let assessmentCalls = 0;

const provider: SyntheticAssessmentProvider = {
  async assess(input: SyntheticAssessmentRequest, signal?: AbortSignal) {
    assessmentCalls += 1;
    return new TestOnlyDeterministicAssessmentProvider().assess(input, signal);
  },
};

const policySource: SyntheticPolicyFixtureSource = {
  async list() {
    return [policyFixture];
  },
};

const contextAuthorization: SyntheticContextAuthorization = {
  async authorize(input) {
    contextAuthorizationCalls += 1;
    return (
      input.callerRef === "synthetic:actor:local-admin" &&
      input.purpose === "SYNTHETIC_CASE_REVIEW" &&
      input.sourceSystem === "synthetic-test" &&
      input.requestedFields.length === 3
    );
  },
};

const contextSource: SyntheticContextSource = {
  async read(input: SyntheticContextRequest) {
    contextSourceCalls += 1;
    if (input.sourceRef.includes("-unavailable")) {
      return { status: "UNAVAILABLE" };
    }
    if (input.sourceRef.includes("-unsupported")) {
      return { status: "UNSUPPORTED" };
    }
    const fields: Record<string, string> = {
      subjectRef: input.subjectRef,
      sourceRef: input.sourceRef,
      revision: input.expectedRevision,
    };
    if (input.sourceRef.includes("-incomplete")) delete fields.revision;
    return {
      status: "AVAILABLE",
      revision: input.sourceRef.includes("-stale")
        ? "synthetic:revision:older"
        : input.expectedRevision,
      fields,
    };
  },
};

@Injectable()
class SyntheticVerticalSliceRuntime {
  constructor(
    @Inject(CaseManagementService)
    private readonly cases: CaseManagementService,
    @Inject(SyntheticCommunityDecisionWorkflowService)
    private readonly reportWorkflow: SyntheticCommunityDecisionWorkflowService,
    @Inject(SyntheticDecisionWorkflowService)
    private readonly decisions: SyntheticDecisionWorkflowService,
  ) {}

  async execute(input: RuntimeRequest, callerRef: string) {
    try {
      return await this.executeFresh(input, callerRef);
    } catch (error) {
      if (error instanceof DecisionIdempotencyConflictError) {
        throw new ConflictException("Synthetic decision idempotency conflict");
      }
      throw error;
    }
  }

  private async executeFresh(
    input: RuntimeRequest,
    callerRef: string,
  ): Promise<Record<string, unknown>> {
    const casePrincipal = {
      actorRef: callerRef,
      role: "SYNTHETIC_ADMIN" as const,
    };
    const reportHash = createHash("sha256")
      .update(input.handoff.eventRef)
      .digest("hex")
      .slice(0, 24);
    const workflowInput = {
      contractVersion: "1.0" as const,
      handoff: input.handoff,
      assessmentFixture: input.assessmentFixture,
      evidenceFixture: input.evidenceFixture,
    };
    const workflow = await this.reportWorkflow.execute(
      workflowInput,
      casePrincipal,
      callerRef,
    );
    if (workflow.status !== "PROCESSED") {
      throw new Error(
        `Synthetic workflow stopped at intake: ${workflow.intake.status}`,
      );
    }
    const replay = await this.reportWorkflow.execute(
      workflowInput,
      casePrincipal,
      callerRef,
    );
    if (replay.status !== "PROCESSED" || replay.intakeStatus !== "DUPLICATE") {
      throw new Error("Synthetic report replay was not deduplicated");
    }
    const decision = workflow.decision;
    const storedDecision = workflow.stored.decision;
    const caseRecord = await this.cases.get(
      workflow.case.caseKey,
      casePrincipal,
    );
    if (!caseRecord)
      throw new Error("Synthetic case disappeared during workflow");

    const reviewRef = `synthetic:review:${reportHash}`;
    const review = {
      reviewRef,
      decisionId: decision.decisionId,
      reviewerRef: "synthetic:actor:original-reviewer",
      outcome: "REVIEW_RECORDED_TEST_ONLY",
      auditRef: `synthetic:audit:review:${reportHash}`,
    };
    const appealId = `synthetic:appeal:${reportHash}`;
    const submitted = submitSyntheticAppeal(
      {
        contractVersion: "1.0",
        appealId,
        decisionId: decision.decisionId,
        requestRef: `synthetic:appeal-request:${reportHash}`,
        appellantRef: "synthetic:actor:appellant",
        originalReviewerRef: review.reviewerRef,
      },
      actor("synthetic:actor:appellant", "SYNTHETIC_APPELLANT"),
    );
    const assigned = assignIndependentSyntheticReviewer(
      submitted,
      "synthetic:actor:appeal-reviewer",
      actor(
        "synthetic:actor:appeal-coordinator",
        "SYNTHETIC_APPEAL_COORDINATOR",
      ),
    );
    const resolved = resolveSyntheticAppeal(
      assigned,
      input.appealOutcome,
      actor("synthetic:actor:appeal-reviewer", "SYNTHETIC_APPEAL_REVIEWER"),
    );
    const appeal: SyntheticAppeal = resolved.correctiveRequest
      ? recordSyntheticOwnerReceipt(
          resolved,
          {
            contractVersion: "1.0",
            requestRef: resolved.correctiveRequest.requestRef,
            receiptRef: `synthetic:owner-receipt:${reportHash}`,
            outcome: "ACKNOWLEDGED",
          },
          actor("synthetic:actor:source-owner", "SYNTHETIC_SOURCE_OWNER"),
        )
      : resolved;
    const shadow = simulateSyntheticShadow({
      decision,
      proposedAction:
        decision.outcome === "REVIEW_REQUIRED"
          ? "SYNTHETIC_REVIEW_QUEUE"
          : "NO_DOMAIN_CHANGE",
    });
    const auditHistory = [
      {
        sequence: 1,
        action: "SYNTHETIC_INTAKE",
        reference: input.handoff.eventRef,
      },
      {
        sequence: 2,
        action: "ASSESSMENT_RECORDED",
        reference: decision.assessmentId,
      },
      {
        sequence: 3,
        action: "DECISION_RECORDED",
        reference: decision.decisionId,
      },
      { sequence: 4, action: "REVIEW_RECORDED", reference: review.reviewRef },
      { sequence: 5, action: "APPEAL_RESOLVED", reference: appeal.appealId },
      {
        sequence: 6,
        action: "SHADOW_SIMULATED",
        reference: shadow.simulationId,
      },
    ];
    const response = {
      case: {
        caseKey: caseRecord.caseKey,
        purpose: caseRecord.purpose,
        syntheticOnly: caseRecord.syntheticOnly,
        sourceReferences: caseRecord.sourceReferences,
        auditActions: caseRecord.auditEvents.map((event) => event.action),
        evidenceReferences: caseRecord.evidenceReferences,
      },
      reportIntake: {
        initialStatus: workflow.intakeStatus,
        replayStatus: replay.intakeStatus,
      },
      assessment: workflow.assessment,
      evidenceIntegrity: decision.evidenceIntegrity,
      decision: storedDecision,
      contextAudit: workflow.stored.auditEvents[0],
      decisionAudit: workflow.stored.auditEvents,
      review,
      appeal,
      shadow,
      auditHistory,
      replayed: workflow.stored.replayed,
    };
    return response;
  }

  history(callerRef: string, subjectRef: string) {
    return this.decisions.history(callerRef, subjectRef);
  }
}

@Controller("test-only/moderation-vertical-slice")
@UseGuards(TestBearerGuard)
class SyntheticVerticalSliceController {
  constructor(
    @Inject(SyntheticVerticalSliceRuntime)
    private readonly runtime: SyntheticVerticalSliceRuntime,
  ) {}

  @Post()
  run(@Req() request: Request, @Body() body: unknown) {
    const principal = request as SyntheticRequest;
    if (
      !principal.syntheticVerticalActor ||
      !principal.syntheticVerticalPrincipalRef
    ) {
      throw new UnauthorizedException();
    }
    const parsed = fixtureInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(
        "Synthetic vertical-slice input is invalid",
      );
    }
    return this.runtime.execute(
      parsed.data,
      principal.syntheticVerticalPrincipalRef,
    );
  }

  @Get(":subjectRef/history")
  history(@Req() request: Request, @Param("subjectRef") subjectRef: string) {
    const principal = request as SyntheticRequest;
    if (
      !principal.syntheticVerticalActor ||
      !principal.syntheticVerticalPrincipalRef
    ) {
      throw new UnauthorizedException();
    }
    return this.runtime.history(
      principal.syntheticVerticalPrincipalRef,
      subjectRef,
    );
  }
}

@Module({
  imports: [WorkflowModule, CasesModule, DecisioningModule],
  controllers: [SyntheticVerticalSliceController],
  providers: [TestBearerGuard, SyntheticVerticalSliceRuntime],
})
class SyntheticVerticalSliceTestModule {}

let app: Awaited<ReturnType<typeof makeApp>>;
let baseUrl: string;
let adapterLookups = 0;

async function makeApp() {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule, SyntheticVerticalSliceTestModule],
  })
    .overrideProvider(PrismaService)
    .useValue({ ping: async () => undefined })
    .overrideProvider(CASE_REPOSITORY)
    .useValue(new InMemoryCaseRepository())
    .overrideProvider(COMMUNITY_REPORT_INBOX)
    .useValue(new TestOnlyInMemoryCommunityReportInbox())
    .overrideProvider(CASE_AUTHORIZATION)
    .useValue(new LocalSyntheticCaseAuthorization())
    .overrideProvider(CASE_FOUNDATION_GATE)
    .useValue({ isEnabled: () => true, canRecordSyntheticAudit: () => true })
    .overrideProvider(SYNTHETIC_ASSESSMENT_PROVIDER)
    .useValue(provider)
    .overrideProvider(SYNTHETIC_POLICY_FIXTURE_SOURCE)
    .useValue(policySource)
    .overrideProvider(SYNTHETIC_CONTEXT_AUTHORIZATION)
    .useValue(contextAuthorization)
    .overrideProvider(SYNTHETIC_CONTEXT_SOURCE)
    .useValue(contextSource)
    .overrideProvider(SYNTHETIC_DECISION_REPOSITORY)
    .useValue(new TestOnlyInMemorySyntheticDecisionRepository())
    .overrideProvider(ENFORCEMENT_EXECUTION_GATE)
    .useValue({ isEnabled: () => true })
    .overrideProvider(SYNTHETIC_ADAPTER_REGISTRY)
    .useValue({
      forDomain() {
        adapterLookups += 1;
        throw new Error("Shadow simulation must not resolve an adapter");
      },
    })
    .compile();
  const testApp = moduleRef.createNestApplication({ logger: ["error"] });
  testApp.use(requestCorrelationLogger);
  await testApp.listen(0, "127.0.0.1");
  return testApp;
}

before(async () => {
  adapterLookups = 0;
  contextAuthorizationCalls = 0;
  contextSourceCalls = 0;
  assessmentCalls = 0;
  app = await makeApp();
  const address = app.getHttpServer().address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (app) await app.close();
});

const requestBody = {
  contractVersion: "1.0",
  handoff: {
    contractVersion: "1.0",
    sourceService: "community-service",
    sourceEventType: "community.report.submitted",
    sourceVersion: "1.0",
    occurredAt: "2026-12-15T00:00:00.000Z",
    eventRef: "synthetic:event:vertical-slice-1",
    reportRef: "synthetic:community-report:vertical-slice-1",
    communityRef: "synthetic:community:vertical-slice-1",
  },
  assessmentFixture: "FINDING_PRESENT",
  appealOutcome: "MODIFIED",
  evidenceFixture: "AVAILABLE",
};

function projectCurrentCommunityOutboxEvent(event: unknown) {
  const source = z
    .object({
      eventId: z.string().min(1).max(128),
      eventType: z.literal("community.report.submitted"),
      version: z.literal("1.0"),
      occurredAt: z.iso.datetime(),
      sourceService: z.literal("community-service"),
      payload: z
        .object({
          reportId: z.string().min(1).max(128),
          communityId: z.string().min(1).max(128),
          reporterId: z.string().min(1).max(128),
          reason: z.string().min(1).max(128),
          priority: z.string().min(1).max(64),
        })
        .passthrough(),
    })
    .passthrough()
    .parse(event);
  return {
    contractVersion: "1.0" as const,
    sourceService: source.sourceService,
    sourceEventType: source.eventType,
    sourceVersion: source.version,
    occurredAt: source.occurredAt,
    eventRef: `synthetic:event:${source.eventId}`,
    reportRef: `synthetic:community-report:${source.payload.reportId}`,
    communityRef: `synthetic:community:${source.payload.communityId}`,
  };
}

test("current Community outbox-shaped synthetic event is projected to the minimized handoff before Nest intake", async () => {
  const projected = projectCurrentCommunityOutboxEvent({
    eventId: "event-synthetic-001",
    topic: "community.events",
    eventType: "community.report.submitted",
    version: "1.0",
    occurredAt: "2026-12-15T00:00:00.000Z",
    sourceService: "community-service",
    payload: {
      reportId: "report-synthetic-001",
      communityId: "community-synthetic-001",
      reporterId: "synthetic-reporter-must-not-cross",
      reason: "TEST_FIXTURE_ONLY",
      priority: "LOW",
    },
  });
  assert.deepEqual(Object.keys(projected).sort(), [
    "communityRef",
    "contractVersion",
    "eventRef",
    "occurredAt",
    "reportRef",
    "sourceEventType",
    "sourceService",
    "sourceVersion",
  ]);
  assert.equal(JSON.stringify(projected).includes("reporterId"), false);
  assert.equal(
    JSON.stringify(projected).includes("reporter-must-not-cross"),
    false,
  );

  const response = await fetch(
    `${baseUrl}/test-only/moderation-vertical-slice`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer synthetic-vertical-slice-test-token",
      },
      body: JSON.stringify({
        ...requestBody,
        handoff: projected,
      }),
    },
  );
  assert.equal(response.status, 201, await response.clone().text());
  const result = (await response.json()) as {
    reportIntake: { initialStatus: string; replayStatus: string };
    decision: { outcome: string };
    case: { sourceReferences: { localId: string }[] };
  };
  assert.deepEqual(result.reportIntake, {
    initialStatus: "ACCEPTED",
    replayStatus: "DUPLICATE",
  });
  assert.equal(result.decision.outcome, "REVIEW_REQUIRED");
  assert.ok(
    result.case.sourceReferences.some(
      (ref) => ref.localId === projected.reportRef,
    ),
  );
  assert.equal(
    JSON.stringify(result).includes("reporter-must-not-cross"),
    false,
  );
});

test("actual Nest application composition runs the full synthetic local vertical slice", async () => {
  const denied = await fetch(`${baseUrl}/test-only/moderation-vertical-slice`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(requestBody),
  });
  assert.equal(denied.status, 401);

  const response = await fetch(
    `${baseUrl}/test-only/moderation-vertical-slice`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer synthetic-vertical-slice-test-token",
      },
      body: JSON.stringify(requestBody),
    },
  );
  assert.equal(response.status, 201, await response.clone().text());
  const result = (await response.json()) as {
    case: {
      purpose: string;
      syntheticOnly: boolean;
      sourceReferences: { localId: string }[];
      evidenceReferences: {
        evidenceKey: string;
        source: { localId: string };
      }[];
      auditActions: string[];
    };
    reportIntake: { initialStatus: string; replayStatus: string };
    evidenceIntegrity: { status: string; scope: string };
    decision: { outcome: string; syntheticOnly: boolean };
    review: { outcome: string };
    appeal: {
      status: string;
      outcome: string;
      correctiveRequest: { status: string };
    };
    shadow: { outcome: string; dispatchStatus: string };
    auditHistory: { action: string }[];
    contextAudit: {
      contextStatus: string;
      fieldsRequested: string[];
      eventType: string;
    };
    decisionAudit: { eventType: string }[];
    replayed: boolean;
  };
  assert.equal(result.case.purpose, "TEST_ONLY");
  assert.equal(result.case.syntheticOnly, true);
  assert.deepEqual(result.reportIntake, {
    initialStatus: "ACCEPTED",
    replayStatus: "DUPLICATE",
  });
  assert.equal(result.case.evidenceReferences.length, 1);
  assert.equal(
    result.case.evidenceReferences[0]?.source.localId,
    requestBody.handoff.reportRef,
  );
  assert.equal(result.evidenceIntegrity.status, "VALIDATED_REFERENCES");
  assert.equal(result.evidenceIntegrity.scope, "REFERENCE_INTEGRITY_ONLY");
  assert.deepEqual(
    result.case.sourceReferences.map((reference) => reference.localId).sort(),
    [
      requestBody.handoff.eventRef,
      requestBody.handoff.reportRef,
      requestBody.handoff.communityRef,
    ].sort(),
  );
  assert.ok(result.case.auditActions.includes("CASE_CREATED"));
  assert.ok(!result.case.auditActions.includes("CASE_CREATE_REPLAY"));
  assert.equal(result.decision.outcome, "REVIEW_REQUIRED");
  assert.equal(result.decision.syntheticOnly, true);
  assert.equal(result.contextAudit.contextStatus, "AVAILABLE");
  assert.deepEqual(result.contextAudit.fieldsRequested, [
    "subjectRef",
    "sourceRef",
    "revision",
  ]);
  assert.ok(
    result.decisionAudit.some(
      (event) => event.eventType === "DECISION_RECORDED",
    ),
  );
  assert.equal(result.review.outcome, "REVIEW_RECORDED_TEST_ONLY");
  assert.equal(result.appeal.status, "RESOLVED");
  assert.equal(result.appeal.outcome, "MODIFIED");
  assert.equal(result.appeal.correctiveRequest.status, "ACKNOWLEDGED");
  assert.equal(result.shadow.outcome, "SIMULATED_ONLY");
  assert.equal(result.shadow.dispatchStatus, "NOT_DISPATCHED");
  assert.equal(adapterLookups, 0);
  assert.deepEqual(
    result.auditHistory.map((event) => event.action),
    [
      "SYNTHETIC_INTAKE",
      "ASSESSMENT_RECORDED",
      "DECISION_RECORDED",
      "REVIEW_RECORDED",
      "APPEAL_RESOLVED",
      "SHADOW_SIMULATED",
    ],
  );
  assert.equal(result.replayed, false);

  const historyResponse = await fetch(
    `${baseUrl}/test-only/moderation-vertical-slice/${encodeURIComponent(requestBody.handoff.communityRef)}/history`,
    {
      headers: { authorization: "Bearer synthetic-vertical-slice-test-token" },
    },
  );
  assert.equal(historyResponse.status, 200);
  const history = (await historyResponse.json()) as {
    decisions: { decisionId: string }[];
    auditEvents: { eventType: string; fieldsRequested: string[] }[];
  };
  assert.ok(
    history.decisions.some(
      (record) => record.decisionId === result.decision.decisionId,
    ),
  );
  assert.equal(JSON.stringify(history).includes("messageBody"), false);
  assert.equal(
    JSON.stringify(history).includes("synthetic:subject:vertical-slice-1"),
    false,
  );
  assert.ok(
    history.auditEvents.some(
      (event) => event.eventType === "CONTEXT_ACCESS_RECORDED",
    ),
  );
});

test("vertical slice redeliveries are idempotent and conflicting reuse is rejected", async () => {
  const headers = {
    "content-type": "application/json",
    authorization: "Bearer synthetic-vertical-slice-test-token",
  };
  const first = await fetch(`${baseUrl}/test-only/moderation-vertical-slice`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...requestBody,
      handoff: {
        ...requestBody.handoff,
        eventRef: "synthetic:event:vertical-slice-2",
        reportRef: "synthetic:community-report:vertical-slice-2",
        communityRef: "synthetic:community:vertical-slice-2",
      },
    }),
  });
  assert.equal(first.status, 201);
  const firstResult = (await first.json()) as {
    decision: { decisionId: string };
    replayed: boolean;
  };
  assert.equal(firstResult.replayed, false);

  const sourceCallsBeforeReplay = contextSourceCalls;
  const assessmentCallsBeforeReplay = assessmentCalls;
  const replay = await fetch(`${baseUrl}/test-only/moderation-vertical-slice`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      ...requestBody,
      handoff: {
        ...requestBody.handoff,
        eventRef: "synthetic:event:vertical-slice-2",
        reportRef: "synthetic:community-report:vertical-slice-2",
        communityRef: "synthetic:community:vertical-slice-2",
      },
    }),
  });
  assert.equal(replay.status, 201);
  const replayResult = (await replay.json()) as {
    decision: { decisionId: string };
    replayed: boolean;
  };
  assert.equal(replayResult.replayed, true);
  assert.equal(
    replayResult.decision.decisionId,
    firstResult.decision.decisionId,
  );
  assert.equal(contextSourceCalls, sourceCallsBeforeReplay);
  assert.equal(assessmentCalls, assessmentCallsBeforeReplay);
  assert.equal(adapterLookups, 0);

  const sourceCallsBeforeConflict = contextSourceCalls;
  const assessmentCallsBeforeConflict = assessmentCalls;
  const conflict = await fetch(
    `${baseUrl}/test-only/moderation-vertical-slice`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...requestBody,
        handoff: {
          ...requestBody.handoff,
          eventRef: "synthetic:event:vertical-slice-2",
          reportRef: "synthetic:community-report:vertical-slice-2",
          communityRef: "synthetic:community:vertical-slice-2",
        },
        assessmentFixture: "FINDING_ABSENT",
      }),
    },
  );
  assert.equal(conflict.status, 409);
  assert.equal(contextSourceCalls, sourceCallsBeforeConflict);
  assert.equal(assessmentCalls, assessmentCallsBeforeConflict);
});

test("context authorization denial is audited before source or assessment access", async () => {
  const previousAuthorizationCalls = contextAuthorizationCalls;
  const previousSourceCalls = contextSourceCalls;
  const previousAssessmentCalls = assessmentCalls;
  const response = await fetch(
    `${baseUrl}/test-only/moderation-vertical-slice`,
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer synthetic-vertical-slice-denied-token",
      },
      body: JSON.stringify({
        ...requestBody,
        handoff: {
          ...requestBody.handoff,
          eventRef: "synthetic:event:vertical-denied",
          reportRef: "synthetic:community-report:vertical-denied",
          communityRef: "synthetic:community:vertical-denied",
        },
      }),
    },
  );
  assert.equal(response.status, 403);
  assert.equal(contextAuthorizationCalls, previousAuthorizationCalls + 1);
  assert.equal(contextSourceCalls, previousSourceCalls);
  assert.equal(assessmentCalls, previousAssessmentCalls);
});

test("context source unavailable, stale, and incomplete outcomes reach stored decisions", async () => {
  const cases = [
    { suffix: "unavailable", expected: "CONTEXT_UNAVAILABLE" },
    { suffix: "stale", expected: "STALE_SOURCE_REVISION" },
    { suffix: "incomplete", expected: "INCOMPLETE_CONTEXT" },
    { suffix: "unsupported", expected: "CONTEXT_UNSUPPORTED" },
  ];
  for (const fixture of cases) {
    const response = await fetch(
      `${baseUrl}/test-only/moderation-vertical-slice`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer synthetic-vertical-slice-test-token",
        },
        body: JSON.stringify({
          ...requestBody,
          handoff: {
            ...requestBody.handoff,
            eventRef: `synthetic:event:context-${fixture.suffix}`,
            reportRef: `synthetic:community-report:context-${fixture.suffix}`,
            communityRef: `synthetic:community:context-${fixture.suffix}`,
          },
        }),
      },
    );
    assert.equal(response.status, 201);
    const result = (await response.json()) as {
      decision: { outcome: string };
      contextAudit: { contextStatus: string };
    };
    assert.equal(result.decision.outcome, fixture.expected);
  }
});

test("concurrent exact deliveries share one synthetic workflow result", async () => {
  const headers = {
    "content-type": "application/json",
    authorization: "Bearer synthetic-vertical-slice-test-token",
  };
  const body = {
    ...requestBody,
    handoff: {
      ...requestBody.handoff,
      eventRef: "synthetic:event:vertical-slice-concurrent",
      reportRef: "synthetic:community-report:vertical-slice-concurrent",
      communityRef: "synthetic:community:vertical-slice-concurrent",
    },
  };
  const send = () =>
    fetch(`${baseUrl}/test-only/moderation-vertical-slice`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  const [left, right] = await Promise.all([send(), send()]);
  assert.equal(left.status, 201);
  assert.equal(right.status, 201);
  const values = (await Promise.all([left.json(), right.json()])) as {
    replayed: boolean;
    reportIntake: { initialStatus: string; replayStatus: string };
    case: { caseKey: string };
  }[];
  assert.deepEqual(values.map((value) => value.replayed).sort(), [false, true]);
  assert.ok(
    values.every((value) =>
      ["ACCEPTED", "DUPLICATE"].includes(value.reportIntake.initialStatus),
    ),
  );
  assert.ok(
    values.every((value) => value.reportIntake.replayStatus === "DUPLICATE"),
  );
  assert.equal(values[0]?.case.caseKey, values[1]?.case.caseKey);
  assert.equal(adapterLookups, 0);
});

test("vertical-slice contract rejects content and real identifiers", async () => {
  const headers = {
    "content-type": "application/json",
    authorization: "Bearer synthetic-vertical-slice-test-token",
  };
  const content = await fetch(
    `${baseUrl}/test-only/moderation-vertical-slice`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...requestBody,
        messageBody: "forbidden content",
      }),
    },
  );
  assert.equal(content.status, 400);

  const realReference = await fetch(
    `${baseUrl}/test-only/moderation-vertical-slice`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        ...requestBody,
        handoff: {
          ...requestBody.handoff,
          eventRef: "synthetic:event:vertical-slice-3",
          reportRef: "report-real-1",
        },
      }),
    },
  );
  assert.equal(realReference.status, 400);
});
