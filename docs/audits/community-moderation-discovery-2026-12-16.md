# Community–Moderation handoff discovery

**Result — BLOCKED for a paired runtime test in the current composition.** Community has a registered report writer and relay. Moderation has a guarded synthetic intake and a separately registered workflow service. There is no registered transport consumer or source projection connecting them. Docker was unavailable to the read-only inspection. No runtime test was attempted.

## Scope and evidence

This report records source inspection and repository state on 2026-12-16. Community paths below are relative to the Community checkout and Moderation paths are relative to this checkout. Source findings describe code paths and conditional behavior. They do not establish deployed configuration, successful delivery or owner approval.

The approved M1–M12 architecture assigns canonical reports and domain governance to Community and central cases and decisions to Moderation. Detailed wire contracts remain proposals. The original twelve MOD-0 reports are absent. The initial summary, original index and MOD0R-01 through MOD0R-10 are available under `Moderation-Handoff-Review/Chalant-Moderation-Handoff/audit/`. These are historical source-audit material.

The repository has `docs/phase-4-readiness.md` and `docs/acceptance/phase-4-readiness-acceptance.md`. No separate Phase 5 readiness or acceptance file was found under `docs/`. The original `audit/` package location is not present at repository root. The available copy is in the directory above.

## Baselines

| Item | Moderation | Community |
| --- | --- | --- |
| Checkout | `C:/Users/motis/Downloads/moderation service` | `C:/Users/motis/Downloads/community` |
| Git | `master`, no HEAD, zero tracked files, project files untracked | `codex/community-release-closure-20261212`, `bc70dbc91aff4996438135690c1727c76354951a`, 3,215 tracked files |
| Working tree | Existing untracked files preserved | 11 modified tracked files, preserved. None is the report service, controller or relay. The shared authentication mode has an unstaged change |
| Pins and local state | Node `24.24.0`, npm `12.2.3`; lockfile and `node_modules` present | Node `22.23.3`, npm `10.9.9`; lockfile and `node_modules` present, Jest command absent |
| Installed shell versions | Node `26.8.1`, npm `11.4.1` | Same shell versions |

The handoff audited Community at `ec69092dd21f689ccdf0bb3a0958812710de445a`. That object exists locally. The current HEAD differs from it in `apps/community-service/src/app.module.ts` within the inspected report/relay paths. The diff adds `RelayService` to the module. The current acceptance record cites `bc70dbc91aff4996438135690c1727c76354951a`, which matches HEAD. An unstaged change in `libs/auth/src/application-auth-mode.ts` forbids legacy mode in production even with the override. Runtime configuration is unknown. Other existing modified files remain untouched.

Moderation has 19 migration directories, newest `20261215130000_community_inbox_source_metadata`. Migration application state was not checked because doing so requires a database connection.

`docker context show` returned `desktop-linux`. `docker info --format '{{.ServerVersion}}'`, `docker ps -a` and `docker compose ls --all --format json` failed because `//./pipe/dockerDesktopLinuxEngine` was absent. Container and project inventories are unavailable. Docker was not started. No database was contacted.

## Community call path

1. `apps/community-service/src/app.module.ts:73` imports `CommunitiesModule`. `apps/community-service/src/communities/communities.module.ts:65` registers `CommunityReportsController` and line 81 provides `CommunityReportService`.
2. `apps/community-service/src/communities/community-extensions.controller.ts:31` and `:38` define `POST communities/:id/report` under the application global prefix. `:116` applies `GlobalAuthGuard`. `reportHub` looks up the Community, maps the reason and obtains `reporterId` from `CurrentUser`. The deprecated `reportedBy` input is ignored. The method has no separate membership guard visible. Additional global authorization and deployed configuration remain unverified. `apps/community-service/src/communities/dto/report-community.dto.ts` defines reason validation and optional description length. `apps/community-service/src/main.ts:128` configures the validation pipe in the inspected bootstrap path.
3. `libs/auth/src/guards/global-auth.guard.ts:38` selects canonical identity unless legacy mode is selected. The legacy HTTP path checks the bearer token. This is source evidence of the guard, not proof of deployed identity configuration.
4. `apps/community-service/src/services/community-report.service.ts:72` implements `createReport` and exports the `HubReportService` alias at line 766. It validates the optional idempotency key, hashes the request, uses a reporter-scoped advisory lock and checks prior submissions. Same key and changed request hash conflict. Without a key a new report ID is generated. The transaction at line 111 reserves throttle capacity and creates a pending report at line 149.
5. The same transaction constructs the envelope at line 167 and inserts the outbox row at line 184. The event has a random `eventId`, topic `community.events`, type `community.report.submitted`, version `1.0`, `occurredAt`, source `community-service` and the payload listed below. The outbox key is `community-report-submitted:<reportId>` and the shard key is the Community ID. `libs/shared-events/src/index.ts:16`, `:31`, `:65` and `:407` define the envelope, topic, type and payload. No source entity revision or correlation ID is set by this producer.
6. `apps/community-service/src/app.module.ts:107` registers `RelayService`. Its `onModuleInit` at `apps/community-service/src/relay/relay.service.ts:553` schedules polling. `claimEligibleRecords` at line 374 claims unlocked or stale rows. `publishOutboxRecords` at line 258 calls `publishEnvelope` for this envelope. `flushBatch` at line 313 marks rows published after that call. Failures schedule exponential backoff, and the relay can move exhausted or stale rows to poison storage. A crash after broker acceptance and before the published update can redeliver.
7. `libs/common-utils/src/events/event-bus.service.ts:276` emits locally and sends to Kafka only if enabled and connected. It can return successfully with no broker send. The stricter `publishEnvelopeToKafka` at line 295 rejects disabled or disconnected Kafka, but this relay does not call it. When Kafka is connected, the send at line 325 requests `acks: -1`. A broker acknowledgement still says nothing about Moderation case creation. Actual broker configuration and delivery were not checked.

`apps/community-service/src/services/community-report-outbox.spec.ts` uses mocked Prisma transactions. `apps/community-service/src/services/community-report.persistence.postgres.integration.spec.ts` contains database-oriented transaction and replay tests. `apps/community-service/src/relay/relay.service.spec.ts` tests relay behavior with test doubles. These tests were read, never run in this task.

## Moderation call path

1. `src/app.module.ts` imports `CasesModule` and `WorkflowModule`. `src/modules/cases/cases.module.ts` registers `LocalSyntheticCaseController`, `SyntheticCommunityReportIntakeService` and the Prisma inbox and case repositories. There is no Kafka consumer, source adapter or Community event subscription in the inspected `src/` path.
2. `src/modules/cases/http/local-synthetic-case.controller.ts:44` guards `POST synthetic/cases/community-reports`, status lookup and manual retry. `src/modules/cases/http/local-synthetic-auth.ts:100` checks the environment gate and authenticates a local synthetic bearer token to a fixed role. `src/config/environment.ts` defaults the feature off and rejects production enablement. This is a local test principal, not Community service authentication.
3. `src/modules/cases/domain/community-report-handoff.ts:10` accepts a strict synthetic v1 projection. A raw Community envelope cannot pass it. The projector in `test/vertical-slice.spec.ts:670` maps a hand-built envelope and discards sensitive fields. It is test code only.
4. `SyntheticCommunityReportIntakeService.accept` in `src/modules/cases/application/synthetic-community-report-intake.service.ts:27` validates, checks case creation authority, reserves an inbox row, claims an attempt, creates or retrieves the case and acknowledges it after checking the persisted case revision. `src/modules/cases/infrastructure/prisma-community-report-inbox.repository.ts:33` uses a semantic hash, unique event and report references and advisory locks. `beginAttempt` at line 93 uses attempt/lease state. `accepted` at line 191 checks the case and fences by attempt. `fail` at line 258 schedules retry or terminal failure. `listDue` at line 299 excludes rows with missing source metadata. The manual `retryDue` method at intake line 269 requires the synthetic admin role. No scheduled retry worker was found.
5. The handoff maps the report reference to a deterministic case key and records event, report and Community references under `synthetic-test`. `src/modules/cases/infrastructure/prisma-case.repository.ts:151` locks the case key, compares initial references on replay and records audit history. Inbox acceptance and case creation are separate transactions. Recovery depends on idempotent case creation and reconciliation; source acknowledgement is not linked to either transaction.
6. `src/modules/workflow/synthetic-community-decision-workflow.service.ts:80` can call intake, load the case, add a synthetic evidence reference and call `SyntheticDecisionWorkflowService`. It supplies fixed test policy and synthetic revision values. The decision workflow invokes context access, assessment and policy evaluation and records a decision through the repository. `src/modules/context/context.module.ts` registers deny-all authorization and an unavailable source. `src/modules/decisioning/decisioning.module.ts` registers an unavailable assessment provider and empty policy fixture source by default. `WorkflowModule` exports the service, but no registered controller or consumer calls its `execute` method. The intake HTTP route does not invoke it. No enforcement dependency is present in this workflow.

`test/vertical-slice.spec.ts:603` overrides Prisma and other providers with in-memory or synthetic test implementations. Its projection and full workflow tests exercise the test composition. `test/community-report-intake.spec.ts` tests service outcomes. `scripts/community-inbox-db-smoke.ts` exercises the Prisma inbox against a configured disposable database. None was run during this investigation.

## Contract and privacy comparison

| Source field or concept | Source emission | Moderation acceptance, storage and use |
| --- | --- | --- |
| `eventId` | Random UUID stored in envelope | Test projection prefixes `synthetic:event:` to form `eventRef`. Inbox unique key and semantic hash use the projected reference. No runtime mapper exists |
| `topic` | `community.events` | Strict handoff has no topic field. Raw envelope is rejected |
| `eventType`, `version`, `sourceService` | `community.report.submitted`, `1.0`, `community-service` | Projected to `sourceEventType`, `sourceVersion`, `sourceService`. Stored as nullable provenance for legacy rows and returned by synthetic status |
| `occurredAt` | Report creation time in ISO form | Accepted as `occurredAt`, stored and returned in status. This is event time, not a revision |
| `payload.reportId` | Canonical Community report ID | Test projection creates `reportRef`. Unique in inbox and hashed for case key. Linked as a source reference |
| `payload.communityId` | Community entity ID | Test projection creates `communityRef`. Linked as a source reference. No reported user or message is implied |
| `payload.reporterId` | Authenticated reporter ID | No accepted field. Test projection drops it before intake. Raw event fails strict validation. No runtime projection has been registered |
| `payload.reason`, `payload.priority` | Community reason and calculated priority | No accepted fields. Test projection drops them. No approved mapping into policy or decision exists |
| `payload.submittedAt` | Same creation time as `occurredAt` | No separate accepted field. Test projection uses envelope time |
| Report text, evidence, attachments | Text and optional evidence can be stored in the canonical report. This event payload does not include them | No accepted fields. No bodies are needed for the synthetic handoff |
| Source revision, correlation, causation | Producer sets no entity revision, correlation ID or causation ID in this event. Envelope type permits optional correlation and causation | No such source value is available to bind. Workflow uses a fixed synthetic revision. It cannot prove real freshness. Do not infer a source revision |
| Outbox `idempotencyKey` | `community-report-submitted:<reportId>` on the row, not the event payload | Inbox uses `eventRef`, unique `reportRef` and a hash of the validated projection. A distinct report created without a submission retry key is a distinct intake |

The synthetic status response includes source metadata, references, attempts, retry time and case linkage. Inbox events record lifecycle metadata. Case and decision audits use synthetic actor and record references. `src/common/request-logging.middleware.ts` logs request ID, method, status and duration without body or path. These source observations do not prove deployed log redaction. The Community relay logs shard keys on successful publication and stores error messages on failure. Review those surfaces before approving a real contract.

## Evidence and gaps

| Evidence | Classification | Limit |
| --- | --- | --- |
| Controller, transaction, outbox and relay registration | SOURCE-VERIFIED at current Community checkout | No service started and no broker delivery observed |
| Guarded synthetic intake, Prisma inbox and workflow registration | SOURCE-VERIFIED | No registered source consumer or automatic intake-to-decision trigger |
| Community unit and PostgreSQL test files, Moderation unit, Nest composition and DB smoke files | TEST DEFINITIONS INSPECTED | No tests executed. Nest vertical slice substitutes in-memory repositories and synthetic providers |
| 2026-12-16 acceptance follow-up | HISTORICAL RUNTIME RECORD | Reports 19 fresh migrations, retained-row upgrade, seven DB smokes and 96 tests passed. No database or paired runtime verification was repeated here |
| MOD0R-01–10 | HISTORICAL SOURCE AUDIT | Original twelve MOD-0 reports missing. No deployed source behavior established |

The largest delivery risk is the relay marking publication complete after local-only emission. Even with Kafka connected, broker acknowledgement and durable Moderation acceptance are separate events. A consumer crash after inbox commit can cause replay. Unique report and event references help only once the same stable projection reaches the inbox. A new event identity or changed projected metadata can produce a conflict. A source revision and end-to-end reconciliation contract are still missing. A case can be written before the inbox is marked accepted, so recovery must verify linkage. The local workflow's fixed revision and test policy cannot authorize a real decision.

## Decisions and prerequisites

- Community owner and Moderation owner need to agree on the exact projection, event identity, source revision availability, publication success condition, acknowledgement boundary and reconciliation ownership.
- Security/IAM must approve service authentication, broker or transport authorization, caller binding and replay protection. The local bearer roles cannot serve as a source identity.
- Product, Trust & Safety and Privacy/Legal must approve case purpose, eligible fields, reason handling, evidence access, retention and deletion. Reporter identity stays excluded from the proposed projection.
- Operations and both service owners must agree retry limits, poison handling, monitoring, recovery and rollback. Production consumption and policy activation remain gated.
- A separately authorized synthetic paired test needs an available isolated runtime, disposable databases, installed pinned toolchains and an actual publisher-to-inbox binding. It must exercise duplicate delivery, crash after inbox commit, retry, lease fencing, reconciliation and the existing decision workflow. The current checkout lacks that binding. No workaround or installation was attempted.

## Score arithmetic

The current scorecard dimensions use `0`, `0.5` or `1` with weights 25%, 20%, 20%, 15%, 10% and 10% for implementation, tests, runtime, security/privacy approval, operations and owner acceptance. Recalculating each row yields

| M | Score | M | Score |
| --- | ---: | --- | ---: |
| M1 | 45% | M7 | 47.5% |
| M2 | 45% | M8 | 50% |
| M3 | 45% | M9 | 32.5% |
| M4 | 32.5% | M10 | 42.5% |
| M5 | 32.5% | M11 | 72.5% |
| M6 | 40% | M12 | 40% |

M1–M7 total 287.5 and mean 41.0714%. M8–M12 total 237.5. All twelve total 525 and mean 43.75%. The dated acceptance record begins with an earlier 42.92% attempt and then records a successful database follow-up. The latest scorecard reflects that follow-up. The whole-repository audit also contains a historical migration-blocked statement. No score was changed in this investigation.

## Verification limits and preservation

Only this report was added. Source, tests, schemas, migrations, configuration, dependencies and acceptance records were left untouched. No Git operations changed either checkout. No tests, builds, migrations, database connections, service starts or stops, container changes, event deliveries or production access occurred. The paired runtime remains unverified.
