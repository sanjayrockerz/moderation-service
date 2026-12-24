# Community synthetic report handoff

## Paired local verification

The actual Community report transaction and relay were exercised against the
durable Moderation inbox using a test-only HTTP transport. The bridge projects
only event/report/community references, source type/version and occurrence time.
It uses stable SHA-256 mappings of synthetic UUIDs for local replay. Reporter,
reason, priority, text, attachments and evidence never enter the projection.
The source has no entity revision or correlation ID in this event. The local
workflow's synthetic revision is a fixture, not source revision evidence.

The source relay now requires broker acknowledgement for report publication
and fences publication/retry updates by lock owner. Broker acknowledgement does
not confirm Moderation case creation. The test transport waits for the durable
workflow result before returning and simulates a crash after acceptance. A
production consumer, broker delivery and end-to-end receipt contract remain
disabled pending owner approval. The existing Community event still contains
reporter identity inside Community's own outbox and original broker envelope.

Status: **synthetic contract and local workflow implemented; proposed wire contract unapproved; live intake blocked**.

## Current local-only contract

The strict `1.0` contract is accepted only in the synthetic local/test boundary. It contains:

| Field             | Meaning                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------- |
| `contractVersion` | Moderation handoff schema version (`1.0`).                                                |
| `sourceService`   | Fixed to `community-service`.                                                             |
| `sourceEventType` | Fixed to `community.report.submitted`.                                                    |
| `sourceVersion`   | Source envelope version (`1.0`).                                                          |
| `occurredAt`      | Validated ISO timestamp from the source event envelope.                                   |
| `eventRef`        | Synthetic reference derived from the source event ID; serves as delivery idempotency key. |
| `reportRef`       | Synthetic reference to the Community report.                                              |
| `communityRef`    | Synthetic reference to the Community entity, the report's subject.                        |

Unknown fields and incompatible source/event/version values are rejected. The contract has no `reporterId`, reason/category, priority, report text, evidence, attachments, or copied source record. The source producer has no separate correlation ID or source/entity revision in its current event; this local handoff does not fabricate either. The decision workflow uses `synthetic:revision:1` only as a test fixture and does not treat it as a source revision.

The exact field set is a **proposal**, not an approved integration contract. `eventRef` reuses source event identity for local dedupe; whether that is sufficient for production correlation/idempotency remains for source owners to decide. The source `occurredAt` is persisted with source service/type/version for new inbox rows. Existing rows keep nullable source metadata; no migration backfills guessed values. Legacy rows without metadata are not listed for retry and currently need owner-approved reconciliation semantics before any real-consumer use.

## Application workflow and gates

`SyntheticCommunityDecisionWorkflowService` is registered in the Nest composition and orchestrates authenticated synthetic report intake, case linkage, reference-only evidence association, M4 context access, deterministic assessment, `TEST_ONLY` policy evaluation, idempotent decision storage and metadata-only history. It has no public controller route and no enforcement dependency. In the application test composition, the context source, assessment provider, policy fixture source and repositories are synthetic/in-memory overrides. Default context authorization denies, the default assessment provider is unavailable, policy fixtures are empty, and policy activation/enforcement remain disabled.

The local test projects a synthetic outbox-shaped event to the minimized handoff before calling the actual Moderation Nest test application. This verifies the projection schema and Moderation composition, **not** execution of Community's producer, transport/outbox delivery, durable cross-service delivery, or a paired Community–Moderation runtime.

## Community source evidence and unresolved decisions

Read-only source inspection at `C:\Users\motis\Downloads\community`, branch `codex/community-release-closure-20261212`, commit `bc70dbc91aff4996438135690c1727c76354951a`, found `CommunityReportService.createReport` persists a Community report and an outbox event in the same Prisma transaction. The source envelope uses event type `community.report.submitted`, version `1.0`, `sourceService: community-service`, event ID and occurrence time. Its payload includes report ID, Community ID, direct `reporterId`, reason, priority and submission time. Report text/evidence are stored in Community but are not in that event. The report target is a Community entity; no reported-user/message target was inferred. These are source-verified facts only, not runtime claims.

No source owner, product, privacy, or security approval for the minimized contract was found. Before a real consumer is authorized, those owners must decide and record the allowed fields/purpose, authentication and authorization, idempotency/correlation, source revision semantics, retry/acknowledgement ownership, retention/audit boundaries, and runtime verification environment. Production case eligibility and reviewer/identity rules remain unresolved in `docs/phase-2-readiness.md`.

## Requirement-to-test evidence

| Requirement       | Local behavior                                                                                                      | Evidence and limit                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `COMM-HANDOFF-01` | Strict, versioned, synthetic-only schema; source/event/version/time validation.                                     | `test/phase2-case-domain.spec.ts`, `test/community-report-intake.spec.ts`; unit evidence.                              |
| `COMM-HANDOFF-02` | Identity/content extras cannot cross the contract; projection selects only the allowlisted refs and event metadata. | `test/vertical-slice.spec.ts`; synthetic in-process test, no Community producer runtime.                               |
| `COMM-HANDOFF-03` | Durable inbox records source metadata for new records; old rows remain null and are excluded from due retries.      | `scripts/community-inbox-db-smoke.ts`; **database verification blocked in current environment**.                       |
| `COMM-HANDOFF-04` | Idempotent inbox/case references, bounded retries, lease fencing and status/reconciliation.                         | `scripts/community-inbox-db-smoke.ts`; previously verified for the earlier schema, current migration not yet replayed. |
| `COMM-HANDOFF-05` | Test-only application orchestration reaches context, assessment, TEST_ONLY policy, decision and audit/history.      | `test/vertical-slice.spec.ts`; actual Moderation Nest app with in-memory test adapters.                                |
| `COMM-HANDOFF-06` | No public decision workflow route or enforcement dispatch; source consumption remains disabled.                     | Source/module review and `test/vertical-slice.spec.ts`; no live source or enforcement call.                            |

No Community source files or external services were modified or contacted for this work. Real Community event consumption remains disabled until the required owner approvals and paired disposable runtime verification exist.
