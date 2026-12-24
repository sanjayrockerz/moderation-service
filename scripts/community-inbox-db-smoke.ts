import assert from "node:assert/strict";
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { PrismaCommunityReportInboxRepository } from "../src/modules/cases/infrastructure/prisma-community-report-inbox.repository.js";
import { assertDisposableDatabaseUrl } from "./assert-disposable-database.js";

const connectionString = assertDisposableDatabaseUrl(process.env.DATABASE_URL);
const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 5_000,
    options: "-c timezone=UTC",
    max: 5,
  }),
});
const repository = new PrismaCommunityReportInboxRepository(prisma as never);
const seed = crypto.randomUUID().replaceAll("-", "");
const event = {
  contractVersion: "1.0" as const,
  sourceService: "community-service" as const,
  sourceEventType: "community.report.submitted" as const,
  sourceVersion: "1.0" as const,
  occurredAt: new Date().toISOString(),
  eventRef: `synthetic:event:inbox-${seed}`,
  reportRef: `synthetic:community-report:inbox-${seed}`,
  communityRef: `synthetic:community:inbox-${seed}`,
};
const exhausted = {
  ...event,
  eventRef: `synthetic:event:inbox-exhaust-${seed}`,
  reportRef: `synthetic:community-report:inbox-exhaust-${seed}`,
};
const racing = {
  ...event,
  eventRef: `synthetic:event:inbox-race-${seed}`,
  reportRef: `synthetic:community-report:inbox-race-${seed}`,
};
const acceptedRace = {
  ...event,
  eventRef: `synthetic:event:inbox-accept-race-${seed}`,
  reportRef: `synthetic:community-report:inbox-accept-race-${seed}`,
};
const reportCollisionA = {
  ...event,
  eventRef: `synthetic:event:inbox-collision-a-${seed}`,
  reportRef: `synthetic:community-report:inbox-collision-${seed}`,
};
const reportCollisionB = {
  ...event,
  eventRef: `synthetic:event:inbox-collision-b-${seed}`,
  reportRef: reportCollisionA.reportRef,
};
const caseKeys = [
  `synthetic:case:inbox-${seed}`,
  `synthetic:case:inbox-race-${seed}`,
];
try {
  await prisma.$connect();
  const parallel = await Promise.all([
    repository.reserve(event),
    repository.reserve(event),
  ]);
  assert.equal(parallel.filter((item) => item.created).length, 1);
  await assert.rejects(
    repository.reserve({
      ...event,
      communityRef: `synthetic:community:changed-${seed}`,
    }),
    /conflicts/i,
  );
  await assert.rejects(
    repository.reserve({ ...event, eventRef: `synthetic:event:other-${seed}` }),
    /conflicts/i,
  );

  const reportCollision = await Promise.allSettled([
    repository.reserve(reportCollisionA),
    repository.reserve(reportCollisionB),
  ]);
  assert.equal(
    reportCollision.filter((item) => item.status === "fulfilled").length,
    1,
  );
  assert.equal(
    reportCollision.filter((item) => item.status === "rejected").length,
    1,
  );

  const firstAttempt = await repository.beginAttempt(event.eventRef);
  assert.equal(firstAttempt, 1);
  await repository.retryableFailure(
    event.eventRef,
    firstAttempt!,
    "SYNTHETIC_TRANSIENT_FAILURE",
  );
  const persistedRetry =
    await prisma.syntheticCommunityReportInbox.findUniqueOrThrow({
      where: { eventRef: event.eventRef },
    });
  assert.equal(persistedRetry.status, "RETRYABLE_FAILURE");
  assert.equal(persistedRetry.attempts, 1);
  assert.ok(persistedRetry.nextAttemptAt);
  await prisma.$executeRaw`UPDATE synthetic_community_report_inbox SET next_attempt_at = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE event_ref = ${event.eventRef}`;
  assert.ok(
    (await repository.listDue(1000)).some(
      (item) => item.eventRef === event.eventRef,
    ),
  );
  const attempt2 = await repository.beginAttempt(event.eventRef);
  assert.equal(attempt2, 2);
  const caseKey = caseKeys[0]!;
  await prisma.syntheticCase.create({
    data: { caseKey, revision: 3, purpose: "TEST_ONLY" },
  });
  await repository.accepted(event.eventRef, attempt2!, caseKey, 3);
  await prisma.$disconnect();
  await prisma.$connect();
  const replay = await repository.reserve(event);
  assert.equal(replay.status, "ACCEPTED");
  assert.equal(replay.created, false);
  assert.equal(replay.caseRevision, 3);
  assert.equal(replay.sourceService, "community-service");
  assert.equal(replay.sourceEventType, "community.report.submitted");
  assert.equal(replay.sourceVersion, "1.0");
  assert.equal(replay.occurredAt?.toISOString(), event.occurredAt);
  const trail = await prisma.syntheticCommunityReportInboxEvent.findMany({
    where: { inbox: { eventRef: event.eventRef } },
    orderBy: { createdAt: "asc" },
  });
  assert.deepEqual(
    trail.map((item) => item.eventType),
    ["RECEIVED", "ATTEMPTED", "RETRY_SCHEDULED", "ATTEMPTED", "ACCEPTED"],
  );
  await assert.rejects(
    prisma.$executeRaw`UPDATE synthetic_community_report_inbox_event SET failure_code = 'ALTERED' WHERE inbox_id = ${persistedRetry.id}`,
    /append-only/i,
  );

  const legacyEventRef = `synthetic:event:legacy-${seed}`;
  await prisma.syntheticCommunityReportInbox.create({
    data: {
      eventRef: legacyEventRef,
      reportRef: `synthetic:community-report:legacy-${seed}`,
      communityRef: `synthetic:community:legacy-${seed}`,
      semanticHash: "0".repeat(64),
    },
  });
  const legacy = await repository.get(legacyEventRef);
  assert.equal(legacy?.status, "PENDING");
  assert.equal(legacy?.sourceService, null);
  assert.equal(legacy?.sourceEventType, null);
  assert.equal(legacy?.sourceVersion, null);
  assert.equal(legacy?.occurredAt, null);
  assert.equal(
    (await repository.listDue(1000)).some(
      (item) => item.eventRef === legacyEventRef,
    ),
    false,
  );

  await repository.reserve(racing);
  const claims = await Promise.all([
    repository.beginAttempt(racing.eventRef),
    repository.beginAttempt(racing.eventRef),
  ]);
  assert.equal(claims.filter((attempt) => attempt !== null).length, 1);
  const firstRaceAttempt = claims.find((attempt) => attempt !== null)!;
  const claimed = await prisma.syntheticCommunityReportInbox.findUniqueOrThrow({
    where: { eventRef: racing.eventRef },
  });
  assert.equal(claimed.attempts, 1);
  await prisma.$executeRaw`UPDATE synthetic_community_report_inbox SET lease_expires_at = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE event_ref = ${racing.eventRef}`;
  const secondRaceAttempt = await repository.beginAttempt(racing.eventRef);
  assert.equal(secondRaceAttempt, 2);
  const fencedCaseKey = `synthetic:case:inbox-race-${seed}`;
  await prisma.syntheticCase.create({
    data: { caseKey: fencedCaseKey, purpose: "TEST_ONLY" },
  });
  assert.equal(
    await repository.retryableFailure(
      racing.eventRef,
      firstRaceAttempt,
      "SYNTHETIC_STALE_WORKER_FAILURE",
    ),
    false,
  );
  assert.equal(
    await repository.accepted(
      racing.eventRef,
      firstRaceAttempt,
      fencedCaseKey,
      1,
    ),
    false,
  );
  assert.equal(
    await repository.accepted(
      racing.eventRef,
      secondRaceAttempt!,
      fencedCaseKey,
      1,
    ),
    true,
  );
  await prisma.$disconnect();
  await prisma.$connect();
  assert.equal((await repository.get(racing.eventRef))?.status, "ACCEPTED");
  const racingEvents = await prisma.syntheticCommunityReportInboxEvent.count({
    where: { inboxId: claimed.id, eventType: "ATTEMPTED" },
  });
  assert.equal(racingEvents, 2);

  await repository.reserve(acceptedRace);
  const acceptedRaceAttempt = await repository.beginAttempt(
    acceptedRace.eventRef,
  );
  assert.ok(acceptedRaceAttempt);
  const acceptedCaseKey = `synthetic:case:inbox-accept-race-${seed}`;
  await prisma.syntheticCase.create({
    data: { caseKey: acceptedCaseKey, purpose: "TEST_ONLY" },
  });
  const acceptedRaceResults = await Promise.all([
    repository.accepted(
      acceptedRace.eventRef,
      acceptedRaceAttempt!,
      acceptedCaseKey,
      1,
    ),
    repository.retryableFailure(
      acceptedRace.eventRef,
      acceptedRaceAttempt!,
      "SYNTHETIC_RACE_FAILURE",
    ),
  ]);
  const acceptedState =
    await prisma.syntheticCommunityReportInbox.findUniqueOrThrow({
      where: { eventRef: acceptedRace.eventRef },
    });
  if (acceptedState.status !== "ACCEPTED") {
    assert.equal(acceptedState.status, "RETRYABLE_FAILURE");
    assert.equal(acceptedRaceResults[1], true);
    await prisma.$executeRaw`UPDATE synthetic_community_report_inbox SET next_attempt_at = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE event_ref = ${acceptedRace.eventRef}`;
    const recoveredAttempt = await repository.beginAttempt(
      acceptedRace.eventRef,
    );
    assert.equal(recoveredAttempt, 2);
    assert.equal(
      await repository.accepted(
        acceptedRace.eventRef,
        recoveredAttempt!,
        acceptedCaseKey,
        1,
      ),
      true,
    );
  } else {
    assert.equal(acceptedState.caseKey, acceptedCaseKey);
    assert.equal(acceptedRaceResults[0], true);
  }

  await repository.reserve(exhausted);
  for (let attempt = 1; attempt <= 5; attempt++) {
    if (attempt > 1) {
      await prisma.$executeRaw`UPDATE synthetic_community_report_inbox SET next_attempt_at = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE event_ref = ${exhausted.eventRef}`;
    }
    const claimedAttempt = await repository.beginAttempt(exhausted.eventRef);
    assert.equal(claimedAttempt, attempt);
    if (attempt === 5) break;
    await repository.retryableFailure(
      exhausted.eventRef,
      claimedAttempt!,
      "SYNTHETIC_RETRY_FAILURE",
    );
  }
  const atLimit = await prisma.syntheticCommunityReportInbox.findUniqueOrThrow({
    where: { eventRef: exhausted.eventRef },
  });
  assert.equal(atLimit.attempts, 5);
  await prisma.$executeRaw`UPDATE synthetic_community_report_inbox SET lease_expires_at = CURRENT_TIMESTAMP - INTERVAL '1 second' WHERE event_ref = ${exhausted.eventRef}`;
  assert.equal(await repository.beginAttempt(exhausted.eventRef), null);
  const terminal = await prisma.syntheticCommunityReportInbox.findUniqueOrThrow(
    { where: { eventRef: exhausted.eventRef } },
  );
  assert.equal(terminal.status, "TERMINAL_FAILURE");
  assert.equal(terminal.failureCode, "RETRY_EXHAUSTED");
  const terminalEvents = await prisma.syntheticCommunityReportInboxEvent.count({
    where: {
      inbox: { eventRef: exhausted.eventRef },
      eventType: "TERMINAL_FAILURE",
    },
  });
  assert.equal(terminalEvents, 1);
  console.log(
    "Synthetic Community inbox DB smoke passed: concurrent idempotency and claims, reportRef collision, semantic conflicts, retry/backoff, expired lease recovery, stale-worker fencing, attempt exhaustion, accepted/failure race, append-only audit, reconciliation and reconnect persistence.",
  );
} finally {
  await prisma.$disconnect();
}
