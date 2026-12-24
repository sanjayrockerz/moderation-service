# Community handoff and policy administration local acceptance

## Result

Local synthetic acceptance passed. The actual Community report transaction and
relay were loaded from the Community checkout and delivered to the running
Moderation Nest application and PostgreSQL inbox. A test HTTP transport replaced
Kafka. The bridge waited for the durable workflow response. A simulated crash
after acceptance, a new relay instance, concurrent redelivery and status lookup
returned one linked case and decision. This does not verify Kafka delivery,
broker acknowledgement, a production consumer or production approval.

Community remains the owner of its report and outbox. The local projection
contains contract version, source service, event type/version, occurrence time
and synthetic event/report/community references. It excludes reporter identity,
reason, priority, report text and evidence. The source envelope still contains
reporter identity inside Community. No source revision or correlation ID is
provided by this event. Synthetic hashed UUIDs are test mappings, not an
approved production identity design.

Policy administration is loopback synthetic only. The existing local token guard
authenticates principals. Admins can create versions and switch them. Observers
can read. The default-disabled synthetic administration and activation flags
must both be enabled for a switch. Switching checks the expected active version
under a database lock. Rollback copies a retired snapshot to a new version and
retires the current version in the same transaction. Database immutability and
audit guards remain in force. Active inert fixtures feed the TEST_ONLY evaluator
only when the gate is enabled. Equal-ranked candidates produce an explicit
conflict. Real policy documents and production activation are unavailable.

## Verification

Moderation used Node 24.24.0 and npm 12.2.3. Commands were run from the
Moderation repository with a synthetic local URL for schema validation and
unique disposable databases for database commands.

| Command | Result |
| --- | --- |
| `npm run format:check` | Pass |
| `npm run lint` | Pass |
| `npm run typecheck` | Pass |
| `npm test` | 103 passed, 0 failed |
| `npm run build` | Pass, including Prisma generation |
| `npm run prisma:validate` | Pass |
| `npm audit --audit-level=high` | 0 vulnerabilities |
| `npm run prisma:migrate:deploy` | 20 migrations applied to each fresh Moderation database |
| `npm run test:db` | All 8 smoke scripts passed |
| `prisma db push --schema C:\\Users\\motis\\Downloads\\community\\apps\\community-service\\prisma\\schema.prisma --config prisma.config.ts` | Fresh empty Community validation database initialized |
| `npm run test:community-policy-paired` | Equivalent executed command `tsx scripts/community-policy-closure-smoke.ts` passed |

The paired script requires `NODE_ENV=test`, `DATABASE_URL`,
`COMMUNITY_REPORT_DATABASE_URL` and `COMMUNITY_REPO_PATH`. It verifies local
host, dedicated database name and role before writes. Both service databases
were on a new loopback-only PostgreSQL 18.6 cluster with separate non-superuser
roles. The final paired run used
`moderation_2e024376d9594582ad33f6ddcd1c2dee_validation` and
`community_8660b1ab28dc4e5b85a22de3a273d3d0_validation` on port 62785.
The cluster was stopped. Temporary cluster directories were retained locally.

The focused Community relay suite passed 33/33 under Node 22.23.3 with a
temporary Jest 30.5.2 harness and Community's Nest 11 dependency. The checkout
had incomplete installed dependencies, so the repository's normal Jest
configuration was not used. The command was
`node <temporary-harness>/node_modules/jest/bin/jest.js --config <temporary-harness>/jest.config.json --runInBand --runTestsByPath apps/community-service/src/relay/relay.service.spec.ts`.
The paired process loaded Community TypeScript under Node 24 with explicit
legacy decorator compilation and used actual Community Prisma persistence.
Initial attempts encountered a missing environment flag, decorator compilation
configuration, a wrong Prisma delegate and a missing Nest injection annotation.
These were corrected. One separate DB attempt encountered a transaction-start
timeout. A later complete fresh run passed.

## Scores and remaining gates

M3 dimensions changed from `0.5, 0.5, 0.5, 0.5, 0.5, 0` to
`0.5, 1, 0.5, 0.5, 0.5, 0` in implementation, tests, runtime,
security/privacy, operations and owner order. This adds 10 points. M7 stays
`0.5, 1, 0.5, 0, 0, 0.5` and 47.5%. Overall is 545/12 = 45.42%,
up from 535/12 = 44.58%. M1–M7 is 307.5/7 = 43.93%, up from
297.5/7 = 42.5%. Other rows and weights are unchanged.

Community and Moderation owners must agree on the real minimized contract,
source revision, acknowledgement and reconciliation ownership. Product,
Privacy, Security and Operations must approve the specific handoff. Product and
Trust & Safety must approve policy content and activation rules. Security/Auth
must approve production policy administration identity and permissions.
No production access, real data, live enforcement, deployment, commit or push
occurred. Existing Community worktree changes were preserved.
