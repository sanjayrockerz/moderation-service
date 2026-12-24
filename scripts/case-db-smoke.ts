import assert from "node:assert/strict";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";
import { CaseAuthorizationDeniedError } from "../src/modules/cases/application/case-authorization.port.js";
import { CaseManagementService } from "../src/modules/cases/application/case-management.service.js";
import { PrismaCaseRepository } from "../src/modules/cases/infrastructure/prisma-case.repository.js";
import { toSyntheticCommunityReportCase } from "../src/modules/cases/domain/community-report-handoff.js";
import type { PrismaService } from "../src/infrastructure/database/prisma.service.js";

const connectionString = assertDisposableDatabaseUrl(process.env.DATABASE_URL);

function newClient() {
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      connectionTimeoutMillis: 5_000,
      options: "-c timezone=UTC",
      max: 2,
    }),
  });
}

const allowedAuthorization = {
  authorize: async () => ({ actorRef: "synthetic:actor:db-smoke" }),
};
const syntheticGate = {
  isEnabled: () => true,
  canRecordSyntheticAudit: () => true,
};

let prisma = newClient();
const caseKey = "synthetic:case:phase2-db-smoke";
const subject = {
  sourceSystem: "synthetic-test" as const,
  kind: "CONTENT" as const,
  localId: "synthetic:subject:phase2-db-smoke" as const,
  revision: "synthetic:revision:1" as const,
};
const source = {
  sourceSystem: "synthetic-test" as const,
  recordType: "synthetic:record-type:test" as const,
  localId: "synthetic:source-record:phase2-db-smoke" as const,
  revision: "synthetic:revision:1" as const,
};
const evidence = {
  evidenceKey: "synthetic:evidence:phase2-db-smoke" as const,
  referenceKind: "SOURCE_RECORD_REF" as const,
  source,
};

try {
  await prisma.$connect();
  const repository = new PrismaCaseRepository(
    prisma as unknown as PrismaService,
  );
  const service = new CaseManagementService(
    repository,
    allowedAuthorization,
    syntheticGate,
  );

  // Community-shaped synthetic event fixture; no Community service or real
  // outbox event is contacted by this local persistence smoke.
  const communityHandoff = toSyntheticCommunityReportCase({
    contractVersion: "1.0",
    sourceService: "community-service",
    sourceEventType: "community.report.submitted",
    sourceVersion: "1.0",
    occurredAt: "2026-12-15T00:00:00.000Z",
    eventRef: "synthetic:event:community-db-smoke",
    reportRef: "synthetic:community-report:community-db-smoke",
    communityRef: "synthetic:community:community-db-smoke",
  });
  let communityCase = await repository.get(communityHandoff.caseKey);
  if (!communityCase) {
    const concurrentHandoffs = await Promise.all([
      service.create(communityHandoff),
      service.create(communityHandoff),
    ]);
    assert.equal(concurrentHandoffs[0]!.id, concurrentHandoffs[1]!.id);
    communityCase = await repository.get(communityHandoff.caseKey);
    assert.ok(communityCase);
    assert.equal(
      communityCase.auditEvents.filter(
        (event) => event.action === "CASE_CREATED",
      ).length,
      1,
    );
    assert.equal(
      communityCase.auditEvents.filter(
        (event) => event.action === "CASE_CREATE_REPLAY",
      ).length,
      1,
    );
  } else {
    const replay = await service.create(communityHandoff);
    assert.equal(replay.id, communityCase.id);
    communityCase = replay;
  }
  assert.equal(communityCase.purpose, "TEST_ONLY");
  assert.equal(communityCase.syntheticOnly, true);
  assert.deepEqual(
    communityCase.sourceReferences.map((reference) => reference.localId).sort(),
    [
      "synthetic:community:community-db-smoke",
      "synthetic:community-report:community-db-smoke",
      "synthetic:event:community-db-smoke",
    ].sort(),
  );
  await assert.rejects(
    service.create(
      toSyntheticCommunityReportCase({
        contractVersion: "1.0",
        sourceService: "community-service",
        sourceEventType: "community.report.submitted",
        sourceVersion: "1.0",
        occurredAt: "2026-12-15T00:00:00.000Z",
        eventRef: "synthetic:event:community-db-smoke",
        reportRef: "synthetic:community-report:community-db-smoke",
        communityRef: "synthetic:community:other-db-smoke",
      }),
    ),
    /different initial references/i,
  );

  let record = await repository.get(caseKey);
  if (!record) {
    const concurrentCreates = await Promise.all([
      service.create({
        caseKey,
        purpose: "TEST_ONLY",
        subjects: [subject],
        sourceReferences: [source],
      }),
      service.create({
        caseKey,
        purpose: "TEST_ONLY",
        subjects: [subject],
        sourceReferences: [source],
      }),
    ]);
    record = (await repository.get(caseKey))!;
    assert.equal(concurrentCreates[0]!.id, concurrentCreates[1]!.id);
    assert.equal(
      record.auditEvents.filter((event) => event.action === "CASE_CREATED")
        .length,
      1,
    );
    assert.equal(
      record.auditEvents.filter(
        (event) => event.action === "CASE_CREATE_REPLAY",
      ).length,
      1,
    );
    assert.equal(record.syntheticOnly, true);
    assert.equal(record.status, "OPEN");
    assert.equal(record.subjects.length, 1);
    assert.equal(record.sourceReferences.length, 1);
  } else if (record.status === "OPEN") {
    const replay = await service.create({
      caseKey,
      purpose: "TEST_ONLY",
      subjects: [subject],
      sourceReferences: [source],
    });
    assert.equal(replay.id, record.id);
    assert.ok(
      replay.auditEvents.some((event) => event.action === "CASE_CREATE_REPLAY"),
    );
  }

  if (record.status === "CLOSED") {
    record = await service.reopen(caseKey);
    assert.equal(record.status, "OPEN");
  }
  if (record.status === "OPEN") {
    assert.equal(record.syntheticOnly, true);
    record = await service.associateSubject(caseKey, {
      sourceSystem: "synthetic-test",
      kind: "INTERACTION",
      localId: "synthetic:interaction:phase2-db-smoke",
    });
    record = await service.associateSourceReference(caseKey, {
      sourceSystem: "synthetic-test",
      recordType: "synthetic:report-reference",
      localId: "synthetic:report:phase2-db-smoke",
    });
    const concurrentAssignments = await Promise.all(
      Array.from({ length: 3 }, () =>
        service.assign(caseKey, "synthetic:reviewer:db-smoke"),
      ),
    );
    record = concurrentAssignments[2]!;
    assert.equal(record.assignedToRef, "synthetic:reviewer:db-smoke");
    record = await service.addEvidenceReference(caseKey, evidence);
    assert.equal(record.evidenceReferences.length, 1);
    record = await service.addEvidenceReference(caseKey, evidence);
    assert.equal(record.evidenceReferences.length, 1);
    const targetKey = "synthetic:case:phase2-relation-target";
    let target = await repository.get(targetKey);
    if (!target) {
      target = await service.create({
        caseKey: targetKey,
        purpose: "TEST_ONLY",
        sourceReferences: [
          {
            sourceSystem: "synthetic-test",
            recordType: "synthetic:report-reference",
            localId: "synthetic:report:relation-target",
          },
        ],
      });
    } else if (target.status === "CLOSED") {
      target = await service.reopen(targetKey);
    }
    target = await service.associateSourceReference(targetKey, {
      sourceSystem: "synthetic-test",
      recordType: "synthetic:report-reference",
      localId: "synthetic:report:relation-target",
    });
    const related = await Promise.all(
      Array.from({ length: 4 }, () =>
        service.relate(caseKey, {
          relatedCaseKey: targetKey,
          relation: "DUPLICATE_OF",
        }),
      ),
    );
    assert.ok(related.every((item) => item.relations.length === 1));
    assert.ok(
      related[0]!.auditEvents.some(
        (event) =>
          event.action === "CASE_DUPLICATE_LINKED" &&
          event.referenceKey === targetKey &&
          event.referenceType === "DUPLICATE_OF",
      ),
    );
    record = await service.close(caseKey);
    assert.equal(record.status, "CLOSED");
    record = await service.reopen(caseKey);
    assert.equal(record.status, "OPEN");
    record = await service.close(caseKey);
    assert.equal(record.status, "CLOSED");
  } else {
    assert.equal(record.syntheticOnly, true);
    assert.equal(record.status, "CLOSED");
    assert.equal(record.subjects.length, 2);
    assert.equal(record.sourceReferences.length, 2);
    assert.equal(record.evidenceReferences.length, 1);
  }

  record = (await service.get(caseKey))!;
  assert.equal(record.status, "CLOSED");
  assert.ok(record.auditEvents.some((event) => event.action === "CASE_READ"));
  const mainCaseAuditCount = record.auditEvents.length;
  await assert.rejects(
    service.addEvidenceReference(caseKey, {
      evidenceKey: "synthetic:evidence:closed-case-attempt",
      referenceKind: "SOURCE_RECORD_REF",
      source,
    }),
    /Closed synthetic cases/,
  );
  assert.equal(
    await prisma.syntheticCaseAuditEvent.count({
      where: { caseId: record.id },
    }),
    mainCaseAuditCount,
  );
  await assert.rejects(
    prisma.syntheticCaseEvidenceRef.create({
      data: {
        caseId: record.id,
        evidenceKey: "synthetic:evidence:closed-case-db-attempt",
        referenceKind: "SOURCE_RECORD_REF",
        sourceSystem: "synthetic-test",
        recordType: "synthetic:record-type:test",
        localId: "synthetic:closed-case-attempt",
        sourceRevision: "synthetic:revision:1",
      },
    }),
    /open synthetic case/i,
  );

  // This separate open fixture exercises the reference-key constraint on every run,
  // including reruns after the lifecycle fixture above has closed.
  const linkCaseKey = "synthetic:case:phase2-reference-link-smoke";
  let linkCase = await repository.get(linkCaseKey);
  if (!linkCase)
    linkCase = await service.create({
      caseKey: linkCaseKey,
      purpose: "TEST_ONLY",
    });
  assert.equal(linkCase.status, "OPEN");
  await assert.rejects(
    service.relate(linkCaseKey, {
      relatedCaseKey: "synthetic:case:phase2-relation-target",
      relation: "DUPLICATE_OF",
    }),
    /report reference on both cases/,
  );
  await assert.rejects(
    prisma.syntheticCaseRelation.create({
      data: {
        caseId: linkCase.id,
        relatedCaseId: (await repository.get(
          "synthetic:case:phase2-relation-target",
        ))!.id,
        relation: "DUPLICATE_OF",
      },
    }),
    /report references/i,
  );
  const linkedEvidence = {
    evidenceKey: "synthetic:evidence:phase2-reference-link-smoke" as const,
    referenceKind: "SOURCE_RECORD_REF" as const,
    source: {
      sourceSystem: "synthetic-test" as const,
      recordType: "synthetic:record-type:reference-link-smoke" as const,
      localId: "synthetic:source:reference-link-smoke" as const,
    },
  };
  linkCase = await service.addEvidenceReference(linkCaseKey, linkedEvidence);
  assert.ok(
    linkCase.auditEvents.some(
      (event) =>
        event.action === "EVIDENCE_REFERENCE_ADDED" &&
        event.referenceKey === linkedEvidence.evidenceKey &&
        event.referenceType === linkedEvidence.referenceKind &&
        event.referenceRevision === "synthetic:unspecified",
    ),
  );
  await assert.rejects(
    prisma.syntheticCaseAuditEvent.create({
      data: {
        caseId: linkCase.id,
        caseKey: linkCaseKey,
        action: "EVIDENCE_REFERENCE_ADDED",
        actorRef: "synthetic:actor:missing-link-test",
        outcome: "ALLOWED",
        syntheticOnly: true,
      },
    }),
    /check constraint/i,
  );

  const denialKey = "synthetic:case:phase2-denial-smoke";
  const denialAlreadyRecorded = await prisma.syntheticCaseAuditEvent.findFirst({
    where: { caseKey: denialKey, action: "AUTHORIZATION_DENIED" },
  });
  if (!denialAlreadyRecorded) {
    const denyService = new CaseManagementService(
      repository,
      {
        authorize: async () => {
          throw new CaseAuthorizationDeniedError();
        },
      },
      syntheticGate,
    );
    await assert.rejects(
      denyService.create({ caseKey: denialKey, purpose: "TEST_ONLY" }),
      /denied/i,
    );
  }
  const denial = await prisma.syntheticCaseAuditEvent.findFirstOrThrow({
    where: { caseKey: denialKey, action: "AUTHORIZATION_DENIED" },
  });
  assert.equal(denial.actorRef, null);
  assert.equal(denial.outcome, "DENIED");
  assert.equal(denial.syntheticOnly, true);
  assert.equal(denial.caseId, null);

  const immutableAuditId = record.auditEvents[0]!.id;
  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_case_audit_event SET outcome = 'DENIED' WHERE id = ${immutableAuditId}::uuid`,
    /append-only|immutable/i,
  );
  await assert.rejects(
    prisma.syntheticCase.create({
      data: {
        caseKey: "phase2:must-reject",
        syntheticOnly: false,
      },
    }),
    /synthetic|check constraint/i,
  );

  await prisma.$disconnect();
  prisma = newClient();
  await prisma.$connect();
  const afterReconnect = await prisma.syntheticCase.findUniqueOrThrow({
    where: { caseKey },
    include: {
      subjects: true,
      sourceReferences: true,
      evidenceReferences: true,
      auditEvents: true,
      relationsFrom: { include: { relatedCase: true } },
    },
  });
  assert.equal(afterReconnect.status, "CLOSED");
  assert.equal(afterReconnect.syntheticOnly, true);
  assert.equal(afterReconnect.subjects.length, 2);
  assert.equal(afterReconnect.sourceReferences.length, 2);
  assert.equal(afterReconnect.evidenceReferences.length, 1);
  assert.equal(afterReconnect.relationsFrom.length, 1);
  assert.ok(afterReconnect.auditEvents.length >= 8);
  const communityAfterReconnect = await prisma.syntheticCase.findUniqueOrThrow({
    where: { caseKey: communityHandoff.caseKey },
    include: { sourceReferences: true, auditEvents: true },
  });
  assert.equal(communityAfterReconnect.purpose, "TEST_ONLY");
  assert.equal(communityAfterReconnect.syntheticOnly, true);
  assert.equal(communityAfterReconnect.sourceReferences.length, 3);
  assert.ok(
    communityAfterReconnect.auditEvents.some(
      (event) => event.action === "CASE_CREATED",
    ),
  );
  console.log(
    "Synthetic case DB smoke passed: Community-shaped synthetic handoff, concurrent idempotent case creation, reference conflict, persistence/reconnect, lifecycle/reopen, idempotent relation links, associations, assignment, reference-only evidence, audit linkage/denial, immutability, production-safe synthetic constraints, and failure handling verified.",
  );
} finally {
  await prisma.$disconnect();
}
