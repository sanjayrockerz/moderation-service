# Integration readiness and baseline — 2026-12-18

## Scope and evidence

This is the internal, synthetic, connector-ready service goal. M1–M12 remain the approved architecture. The new score is a separate engineering measure and does not change the historical M1–M12 rubric or grant approval. Real source integrations, production data, deployment and live operations are future gates. Their absence alone earns no penalty here.

Evidence labels used below

- **VERIFIED_THIS_TASK** — repository inventory, source/record presence, Git state, static source inspection, link and arithmetic checks only.
- **REPORTED_PRIOR_ACCEPTANCE** — results reported by the linked historical acceptance records. No application, test or database was run in this task.
- **SOURCE_ONLY** — inspected code or MOD-0R audit observations. This establishes structure and intended behavior, not execution.
- **NOT_VERIFIED** — no sufficient evidence for the specified behavior or environment.
- **DEFERRED_FUTURE_INTEGRATION** — intentionally outside the internal denominator.

## Phase 0 — locked baseline

The session workspace was `C:/Users/motis/OneDrive/Desktop/Documents/ChatGPT/Chalant(San)`. The inspection working directory and repository root were `C:/Users/motis/Downloads/moderation service`. Branch `master`, no HEAD or Git history, zero tracked files and 206 untracked files under the standard ignore rules. The ignored environment file was not read. Commit-level attribution and a clean tracked baseline are unavailable. Existing files were preserved.

The pinned versions in `.nvmrc`, `.node-version` and `package.json` are Node 24.24.0 and npm 12.2.3. Installed dependencies and build output exist locally; their presence does not verify a build. There are 23 migration directories. Database migration state was not queried.

The repository contains the Engineering Handoff, extracted receiving package, MOD-0 initial summary, MOD-0R 01–10 and consolidated handoff. The original twelve individual MOD-0 reports are absent from the package, as recorded by the [audit index](../Moderation-Handoff-Review/Chalant-Moderation-Handoff/audit/Original-audit-index.md). Their contents were not inferred. The [MOD-0R handoff](../Moderation-Handoff-Review/Chalant-Moderation-Handoff/audit/Chalant-MOD-0R-Architecture-Handoff.md) is source-only. External repositories were not accessed. No separate Phase 2 acceptance file was found beyond the acceptance section of [Phase 2 readiness](phase-2-readiness.md).

Read the [architecture](architecture.md), [requirements](requirements-and-domain-model.md), [contracts](integration-contracts.md), [plan](implementation-plan.md), [open decisions](open-decisions.md), [progress](progress.md), [legacy scorecard](implementation-scorecard.md), phase records, acceptance records and [Priority 5 track record](integration/priority-5-local.md). Historical acceptance reports are evidence of what was reported then. The most recent local report is [handoff reconciliation](acceptance/local-handoff-reconciliation-2026-12-18.md).

### Historical score reconciliation

The current scorecard's rows use implementation 25%, tests 20%, runtime 20%, security/privacy approval 15%, operations 10% and owner acceptance 10%. Each dimension is 0, 0.5 or 1. The row scores are

| M | Score |
| --- | ---: |
| M1 | 55 |
| M2 | 45 |
| M3 | 55 |
| M4 | 32.5 |
| M5 | 32.5 |
| M6 | 40 |
| M7 | 47.5 |
| M8 | 50 |
| M9 | 32.5 |
| M10 | 42.5 |
| M11 | 72.5 |
| M12 | 40 |

The sum is 545, so the legacy overall is **545 / 12 = 45.42%**. M1–M7 total 307.5, so **307.5 / 7 = 43.93%**. M8–M12 total 237.5. The current scorecard and its [latest score-changing acceptance](acceptance/community-policy-local-2026-12-16.md) agree. The [2026-12-15 whole-repository audit](audits/whole-repository-audit-2026-12-15.md) reported 525 / 12 = 43.75%; the [connected workflow acceptance](acceptance/connected-workflow-auth-2026-12-16.md) reported the intermediate 535 / 12 = 44.58%. Later M3 test credit added 10 points to 545. The [Priority 5 acceptance](acceptance/priority-5-local-2026-12-17.md) and latest reconciliation report retained 545. These are different dated baselines, not contradictory current totals. No historical score was changed.

## Phase 1 — fixed internal rubric

Freeze the following 24 equally weighted requirements, two per M decision, before calculating the score below. The denominator is 24 for every dimension. No requirement is removed for being difficult. A change to this inventory or weighting requires a separately dated rubric revision and a comparable rescore. Scope is local and synthetic. A production capability is excluded only where the requirement explicitly describes its safe local seam.

The five dimension ratings are **I** implementation 35%, **T** automated unit/contract tests 25%, **P** persisted local synthetic workflow verification 20%, **S** security/privacy by design 10%, and **D** reproducible local setup, migrations and handoff documentation 10%. Each rating is 0 for no evidence, 0.5 for partial evidence, or 1 for complete evidence for that requirement. A source-only observation cannot earn P or T credit. P requires a reported PostgreSQL-backed workflow for the particular behavior, with 0.5 for only a subset. S measures local fail-closed controls and negative tests, not formal approval. D requires a runnable local procedure and expected result for full credit, with 0.5 for partial references. Historical test and DB records can supply reported credit, which remains subject to fresh verification.

For each dimension, divide the sum of its 24 ratings by 24. The final score is 35 × I/24 + 25 × T/24 + 20 × P/24 + 10 × S/24 + 10 × D/24, where each letter denotes its rating sum. Do not round until the final result.

Integration-ready requires all of the following

1. Map every in-scope requirement to a module and test or an explicit future gate.
2. Exercise core workflows through the actual Nest composition and persistence adapters.
3. Validate bounded, versioned, idempotent contracts and document timeout/failure behavior.
4. Keep allegation, assessment, finding, decision, case, evidence reference, appeal and enforcement distinct.
5. Test default-deny access, minimization, audit and production-disabled gates.
6. Reproduce migrations and restart/recovery behavior locally.
7. Provide synthetic seams for future source tracks without requiring source-repository changes.
8. Resolve internal blockers, tracking external approvals separately.
9. Reach at least 90% with no critical security/privacy requirement rated zero. Critical requirements are M1a, M3a, M4a, M4b, M6a, M7a, M8a, M9a, M9b, M10a, M12a and M12b. A numerical pass alone cannot override an open internal blocker or missing current verification.

### Fixed requirement inventory and ratings

Ratings combine historical evidence with the Phase 2–3 checks linked in E13–E14. Each row links the evidence group below. Partial documentation credit means the behavior has references but lacks a complete per-requirement reproducible procedure. Status describes internal functional scope and reported evidence, not production approval.

| ID | Fixed internal requirement | Status | I | T | P | S | D | Evidence and reason |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- |
| M1a | Authenticated central decision path with case and policy provenance | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 1 | 0.5 | [E1](#e1) — Reported connected DB workflow binds caller, case and policy; production authority remains deferred. |
| M1b | Immutable, idempotent decision history and linked correction | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 1 | 0.5 | [E1](#e1) — Reported DB replay, conflict and append-only checks cover local history. |
| M2a | Strict bounded versioned contracts at application boundaries | PARTIAL | 1 | 1 | 0.5 | 1 | 0.5 | [E2](#e2) — Contract rejection is tested; persisted coverage samples the connected path, not every contract. |
| M2b | Owned, versioned extension registration and rejection | PARTIAL | 0.5 | 1 | 0 | 0.5 | 0.5 | [E2](#e2) — Registry and negative tests exist; no persisted extension lifecycle is evidenced. Registration ownership remains limited to the local seam. |
| M3a | Immutable policy versions with gated switch and rollback | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 1 | 0.5 | [E3](#e3) — Reported DB administration verifies local TEST_ONLY switching and rollback. |
| M3b | Deterministic scope precedence and explicit conflict outcomes | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 1 | 0.5 | [E3](#e3) — Reported database fixture evaluation covers conflicts; broader rollout semantics are excluded. |
| M4a | Authorize purpose and fields before synthetic context access | PARTIAL | 1 | 1 | 1 | 1 | 0.5 | [E13](#e13) — Core DB smoke verifies denial before source access and decision lookup. |
| M4b | Bind context references and revisions; represent unavailable or incomplete results | PARTIAL | 1 | 1 | 1 | 1 | 0.5 | [E13](#e13) — Persisted stale, unavailable, unsupported and incomplete context outcomes. |
| M5a | Provider-neutral assessment with provenance, timeout and uncertainty | PARTIAL | 1 | 1 | 1 | 0.5 | 0.5 | [E13](#e13) — Persisted timeout, failure, unsupported, stale provenance and uncertainty. |
| M5b | Reproducible synthetic assessment evaluation and failure cases | PARTIAL | 1 | 1 | 1 | 0.5 | 0.5 | [E13](#e13) — Repeatable DB fixture scenarios cover provider and context failures. |
| M6a | Validate reference-only evidence integrity and explicit failure states | PARTIAL | 1 | 1 | 1 | 1 | 0.5 | [E13](#e13) — Persisted missing, incomplete, stale, unavailable and conflicting references. |
| M6b | Keep assessment, finding, decision and correction distinct and linked | PARTIAL | 1 | 1 | 1 | 1 | 0.5 | [E13](#e13) — New validated findings have separate immutable records linked to assessments; legacy rows are not backfilled. |
| M7a | Strict report projection and idempotent central case linkage | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 1 | 0.5 | [E7](#e7) — Reported durable inbox and case smoke cover duplicate and conflicting input. |
| M7b | Fence retry attempts and expose reconciliation without false completion | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 1 | 0.5 | [E7](#e7) — Reported DB replay, leases, restart and interrupted decision checks support the local receiver. Source outboxes remain deferred. |
| M8a | Persist enforcement operation state and validate owner receipts | PARTIAL | 1 | 1 | 1 | 0.5 | 0.5 | [E8](#e8) — Synthetic DB operation and receipt checks are reported; authorization is default-deny and owner authority is simulated. |
| M8b | Exercise retry, stale/partial receipts and reconciliation with inert adapters | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 1 | 0.5 | [E8](#e8) — Reported DB smoke covers synthetic retry/reconcile and immutable receipts. |
| M9a | Validate source-scoped pseudonyms and trusted derivation boundaries | PARTIAL | 0.5 | 1 | 0 | 0.5 | 0.5 | [E9](#e9) — Structural namespace checks exist; approved keyed derivation and persisted verification are absent. |
| M9b | Deny resolution by default and require audit before resolver access | PARTIAL | 0.5 | 1 | 0.5 | 0.5 | 0.5 | [E14](#e14) — Synthetic audit adapter and resolver ordering verified against PostgreSQL; production binding remains unavailable. |
| M10a | Persist synthetic appeal lifecycle with independent reviewer checks | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 1 | 0.5 | [E10](#e10) — Reported appeal DB smoke covers independent assignment, transitions and concurrency. |
| M10b | Keep correction pending until a matching owner receipt | PARTIAL | 1 | 1 | 1 | 0.5 | 0.5 | [E10](#e10) — Synthetic receipt checks persist; owner authority is simulated, so the security boundary is only partly evidenced. |
| M11a | Compose Nest modules with validated configuration and separate health/readiness | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 1 | 0.5 | [E11](#e11) — Reported application startup and DB readiness checks cover the local composition. |
| M11b | Replay migrations and reproduce local PostgreSQL setup and checks | COMPLETE_FOR_INTERNAL_SCOPE | 1 | 1 | 1 | 0.5 | 1 | [E11](#e11) — Reported fresh replay and smoke plus documented setup provide local evidence; runtime and migration roles are not separated. |
| M12a | Simulate a shadow proposal with no enforcement dispatch | PARTIAL | 1 | 1 | 1 | 1 | 0.5 | [E15](#e15) — Immutable persisted proposal, concurrent replay and invalid-action rejection verified locally. |
| M12b | Rehearse local authority transfer, rollback and replay without dual authority | PARTIAL | 1 | 1 | 1 | 0.5 | 0.5 | [E14](#e14) — Persisted single-phase simulation, rollback and replay; internal access controls remain partial and no real authority transfers. |

## Score calculation

| Dimension | Sum / 24 | Dimension score | Weight | Contribution |
| --- | ---: | ---: | ---: | ---: |
| I | 22.5 / 24 | 93.75% | 35% | 32.81 |
| T | 24 / 24 | 100.00% | 25% | 25.00 |
| P | 21 / 24 | 87.50% | 20% | 17.50 |
| S | 19.5 / 24 | 81.25% | 10% | 8.13 |
| D | 12.5 / 24 | 52.08% | 10% | 5.21 |

**Integration-Readiness Score = 88.65%** using unrounded contributions. The previous 87.81% score increased by 0.83 points using unrounded values. The 90% threshold remains unmet by 1.35 points. The legacy score remains 45.42%. See [Phase 3 acceptance](acceptance/internal-phase-3-cases-connectors-2026-12-18.md) for scope and limits.
## Evidence index

All source paths below are relative to the repository root. Code presence was inspected in this task. Test paths identify existing tests; execution and database results are **REPORTED_PRIOR_ACCEPTANCE** only. Where a report describes a broader suite, it does not establish every negative case in PostgreSQL.

### E1

- Source: `src/modules/decisioning/application/synthetic-decision-workflow.service.ts`, `src/modules/decisioning/infrastructure/prisma-synthetic-decision.repository.ts`.
- Tests: `test/authenticated-workflow.spec.ts`, `test/decision-repository.spec.ts`, `scripts/decision-db-smoke.ts`, `scripts/connected-workflow-db-smoke.ts`.
- Report: [connected workflow](acceptance/connected-workflow-auth-2026-12-16.md), [reconciliation](acceptance/local-handoff-reconciliation-2026-12-18.md). Local case binding, replay and append-only history.

### E2

- Source: `src/modules/domain-contracts/domain/contracts.ts`, `src/modules/domain-contracts/domain/extension-registry.ts`.
- Tests: `test/phase1-domain.spec.ts`, `test/vertical-slice.spec.ts`.
- Report: [M1–M4 deep implementation](acceptance/m1-m4-deep-implementation-2026-12-14.md). Extension lifecycle persistence has no dedicated reported run.

### E3

- Source: `src/modules/policy/application/policy-management.service.ts`, `src/modules/policy/infrastructure/prisma-policy.repository.ts`, `src/modules/policy/domain/policy-precedence.ts`, `src/modules/decisioning/application/decision-pipeline.ts`.
- Tests: `test/policy-management.spec.ts`, `test/decision-pipeline.spec.ts`, `scripts/policy-db-smoke.ts`.
- Report: [local policy administration](acceptance/community-policy-local-2026-12-16.md). TEST_ONLY versions, switch, rollback and conflict evaluation.

### E4

- Source: `src/modules/context/application/synthetic-context-access.ts`, `src/modules/context/infrastructure/local-synthetic-context.ts`, `src/modules/context/context.module.ts`.
- Tests: `test/synthetic-context-access.spec.ts`, `test/context-module.spec.ts`, `scripts/connected-workflow-db-smoke.ts`.
- Report: [connected workflow](acceptance/connected-workflow-auth-2026-12-16.md). Reference-only synthetic context; negative paths are not all persisted.

### E5

- Source: `src/modules/decisioning/application/decision-pipeline.ts`, `src/modules/decisioning/infrastructure/test-only-deterministic-assessment.provider.ts`.
- Tests: `test/assessment-evidence.spec.ts`, `test/decision-pipeline.spec.ts`, `scripts/connected-workflow-db-smoke.ts`.
- Report: [M5–M7 implementation](acceptance/m5-m7-implementation-2026-12-14.md), [connected workflow](acceptance/connected-workflow-auth-2026-12-16.md). Failure fixtures and timeouts are primarily test-level.

### E6

- Source: `src/modules/decisioning/domain/evidence-integrity.ts`, `src/modules/decisioning/domain/contracts.ts`, `src/modules/decisioning/infrastructure/prisma-synthetic-decision.repository.ts`.
- Tests: `test/assessment-evidence.spec.ts`, `scripts/decision-db-smoke.ts`, `scripts/case-db-smoke.ts`.
- Report: [M5–M7 implementation](acceptance/m5-m7-implementation-2026-12-14.md), [reconciliation](acceptance/local-handoff-reconciliation-2026-12-18.md). Reference validity is not product evidence sufficiency.

### E7

- Source: `src/modules/cases/application/synthetic-community-report-intake.service.ts`, `src/modules/cases/infrastructure/prisma-community-report-inbox.repository.ts`, `src/modules/local-integrations/local-source-inbox.repository.ts`, `src/modules/local-integrations/local-source-workflow.service.ts`.
- Tests: `test/community-report-intake.spec.ts`, `scripts/community-inbox-db-smoke.ts`, `scripts/local-integrations-db-smoke.ts`.
- Report: [reconciliation](acceptance/local-handoff-reconciliation-2026-12-18.md), [Priority 5](acceptance/priority-5-local-2026-12-17.md). Local inbox and case linkage; no autonomous source relay.

### E8

- Source: `src/modules/enforcement/application/enforcement.service.ts`, `src/modules/enforcement/application/enforcement-ports.ts`, `src/modules/enforcement/infrastructure/prisma-enforcement.repository.ts`.
- Tests: `test/enforcement.spec.ts`, `scripts/enforcement-db-smoke.ts`.
- Report: [Phase 3 acceptance](phase-3-acceptance.md). Synthetic adapter and owner receipts only.

### E9

- Source: `src/modules/identity/application/identity-resolution.ts`, `src/modules/identity/identity.module.ts`.
- Tests: `test/identity-resolution.spec.ts`.
- Report: [context and identity acceptance](acceptance/community-decision-context-identity-2026-12-15.md). The registered authorization denies and audit/resolver adapters remain unavailable. E14 verifies a separate synthetic audit adapter; approved keyed derivation remains absent.

### E10

- Source: `src/modules/appeals/application/synthetic-appeal-management.service.ts`, `src/modules/appeals/infrastructure/prisma-synthetic-appeal.repository.ts`.
- Tests: `test/appeals-shadow.spec.ts`, `scripts/appeal-db-smoke.ts`.
- Report: [reconciliation](acceptance/local-handoff-reconciliation-2026-12-18.md). Synthetic independent review, revision checks and matching corrective receipts.

### E11

- Source: `src/app.module.ts`, `src/config/environment.ts`, `src/modules/health/health.service.ts`, `src/infrastructure/database/prisma.service.ts`, `prisma/migrations/`, `docker-compose.yml`.
- Tests: `test/config.spec.ts`, `test/health.spec.ts`, `scripts/db-smoke.ts`, `scripts/assert-disposable-database.ts`.
- Reports: [Phase 0 acceptance](phase-0-acceptance.md), [reconciliation](acceptance/local-handoff-reconciliation-2026-12-18.md); [README local setup](../README.md). Local app and migration roles share schema ownership, so least-privilege separation is partial.

### E12

- Source: `src/modules/shadow/domain/shadow-simulation.ts`, `src/config/environment.ts`, `src/modules/policy/application/policy-management.service.ts`.
- Tests: `test/appeals-shadow.spec.ts`, `test/config.spec.ts`, `test/policy-management.spec.ts`.
- Reports: [Phase 3 acceptance](phase-3-acceptance.md), [local policy administration](acceptance/community-policy-local-2026-12-16.md). E14 verifies a persisted synthetic rollout rehearsal. No real authority transfer or persisted shadow proposal is established.

### E13

- [Phase 2 acceptance](acceptance/internal-phase-2-core-engine-2026-12-18.md) and [Phase 3 acceptance](acceptance/internal-phase-3-cases-connectors-2026-12-18.md). New validated findings are separately persisted and immutable, with no historical backfill. The [core DB smoke](../scripts/core-engine-db-smoke.ts) exercises persisted failure outcomes and versioned correction. The [connector DB smoke](../scripts/case-connectors-db-smoke.ts) verifies local synthetic contracts and evidence access.

### E14

- `scripts/synthetic-readiness-db-smoke.ts` verifies synthetic identity audit ordering and persisted rollout replay. `test/synthetic-rollout.spec.ts` checks the production-disabled gate. These are local simulations, not identity approval or live authority transfer.

### E15

- [Phase 4](acceptance/internal-phase-4-local-2026-12-18.md) and [Phase 5](acceptance/internal-phase-5-local-2026-12-18.md) verify persisted shadow proposals, guarded rollout observations and local runtime acceptance. No real dispatch or authority transfer occurred.

## Future integration and approval register

These gates are **DEFERRED_FUTURE_INTEGRATION** and do not add requirements to the 24-item denominator. The local seams and their limits are recorded in [Priority 5](integration/priority-5-local.md). No real consumer or authority transfer is approved by this score.

| Track or decision | Future gate | Owner and prohibited action |
| --- | --- | --- |
| Community entity reports | BLOCKED_ON_APPROVAL | Community, Product, Privacy, Security and Operations approve minimized fields, source revision, acknowledgement and retention before real consumption. |
| Anonymous Chat | BLOCKED_ON_APPROVAL | Chat and Privacy approve session-scoped handoff and identity exclusion. Existing Chat authority remains intact. |
| Normal DM | BLOCKED_ON_APPROVAL | Chat, Product and Privacy approve report-only scope and revision handling. Proactive private-message assessment remains prohibited. |
| Normal Group Chat | BLOCKED_ON_APPROVAL | Chat and group governance owners approve scope, report delivery and action boundaries. No group-role or membership changes. |
| Community Messaging | BLOCKED_ON_APPROVAL | Messaging and Community owners approve a distinct message report producer and channel authorization. No copied message bodies. |
| Realtime | BLOCKED_ON_APPROVAL | Domain owners define owner-issued operation, generation and receipt semantics before any real delivery or eviction action. |
| Auth workload identity | BLOCKED_ON_APPROVAL | Auth and Security approve issuer, audience, grants, key rotation and revocation before live credentials. |
| Profile and exceptional identity | BLOCKED_ON_APPROVAL | Privacy, Security, Product and Auth/Profile approve a justified purpose and contract before resolution. |
| Policy taxonomy and assessment modes | BLOCKED_ON_APPROVAL | Product and Trust & Safety approve policy, thresholds, permitted surfaces and outage posture before activation. |
| Evidence purpose and retention | BLOCKED_ON_APPROVAL | Privacy/Legal, Records and source owners approve access, retention, deletion and legal holds before real evidence handling. |
| Reviewer and appeal authority | BLOCKED_ON_APPROVAL | Trust & Safety, Product and Privacy approve roles, eligibility, deadlines and remedies before real review. |
| Enforcement authority | BLOCKED_ON_APPROVAL | Domain owners and Product approve action scope, receipt and rollback before any real action. |
| Deployment and operations | NOT_STARTED | Security/DBA and Operations approve separate database roles, secrets, backups/restore, deployment, monitoring and rollback before release. |

See [open decisions](open-decisions.md) and [Phase 2 readiness](phase-2-readiness.md) for the complete decision register. No individual approver is named in the available records.

## Largest internal gaps and next gates

1. **M12b** has a synthetic persisted rehearsal. Production authority transfer and operational acceptance remain deferred.
2. **M9a–b** retain unresolved trusted derivation and identity authority. The synthetic audit adapter is tested separately and remains unbound in the default module.
3. **M2b** lacks complete persisted synthetic evidence. Add focused application-level failure/replay scenarios where useful, without real source access.
4. **Documentation** lacks per-requirement runnable procedures for most rows. Establish reproducible local scenarios and expected outcomes, then rerun on the pinned toolchain in a separately authorized verification task.

The Phase 0–1 baseline above is historical. Internal Phases 2–3 have since been exercised locally as recorded in the acceptance links. The original denominator and weights remain unchanged.

## Capability gate crosswalk

| Decision | Future gate |
| --- | --- |
| M1 | Domain-owner decision authority and approved platform decision scope |
| M2 | Domain-owned versioned extensions and compatibility agreements |
| M3 | Product and Trust & Safety policy content and activation approval |
| M4 | Source-owner and Privacy approval for purpose-bound fields and retrieval |
| M5 | Product/Privacy approval for assessment modes and quality targets |
| M6 | Privacy/Legal and source-owner evidence purpose and retention |
| M7 | Source-owner report contract and delivery acknowledgement |
| M8 | Domain-owner action scope and effect receipt authority |
| M9 | Auth/Profile and Privacy approval for exceptional resolution |
| M10 | Trust & Safety and Product reviewer and appeal authority |
| M11 | Security/DBA and Operations release, role separation and recovery |
| M12 | Domain owners and Operations approve shadow parity, cutover and rollback |

## Historical Phase 0–1 documentation verification

`git rev-parse --show-toplevel`, `git branch --show-current`, `git rev-parse --verify HEAD`, `git status --short`, `git ls-files` and `git log -5 --oneline` established the baseline. HEAD and log were unavailable. A PowerShell read-only check parsed all 24 rating rows and the first 12 legacy rows, recomputed the weighted totals, and found zero missing links or source references in this document. `git diff --check` exited successfully but cannot check untracked files. SHA-256 comparison of 189 protected source, test, schema, script, configuration and infrastructure files matched before and after inspection.

No application tests, builds, database queries, migrations, Docker commands, dependency installs, external repository access or service starts were performed in that documentation task. The subsequent [Phase 2](acceptance/internal-phase-2-core-engine-2026-12-18.md) and [Phase 3](acceptance/internal-phase-3-cases-connectors-2026-12-18.md) records contain local execution evidence. Legacy approval credits remain historical claims.



