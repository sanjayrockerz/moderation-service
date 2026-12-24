# Chalant Moderation — End-to-End Service Readiness and Handoff Audit (2026-12-19)

## 1. Executive Verdict

**Verdict: `CONDITIONALLY_READY`**

The standalone Moderation service is **technically sound and locally verified** for engineers to begin designing and prototyping source-connector contracts against its documented ports, schemas, and synthetic workflows. All 116 automated unit/application tests, static checks (`format:check`, `lint`, `typecheck`, `prisma:validate`, `build`), fresh 27-migration replay from empty on PostgreSQL 18.6, and all 12 database-backed smoke scripts (including Nest loopback startup and restart replay) passed during this audit.

However, the repository is **`CONDITIONALLY_READY`** rather than unconditionally `READY_FOR_INTEGRATION_HANDOFF` because:

1. **No Git baseline exists**: Branch `master` has no `HEAD` commit and all files are untracked, preventing diffing, bisecting, or clean branching by receiving engineers.
2. **Database role separation is incomplete**: `moderation_app` currently owns the local `moderation_dev` and `moderation_shadow` schemas (DDL + DML), rather than separating a migration-owner role from a DML-only runtime credential.
3. **Minor module-boundary blurs exist**: `SyntheticShadowService` injects `PrismaService` directly; `SyntheticRolloutService` imports concrete `PrismaSyntheticRolloutRepository`; `ServiceAccessGuard` co-locates its Prisma repository; `local-integrations` lacks an `application/` vs `infrastructure/` split; and `SyntheticPolicyAdminController` imports `LocalSyntheticCaseAuthGuard` from `cases`.
4. **Environment parity gaps**: Verification ran on Node `v26.8.1` / npm `11.4.1` (pinned `24.24.0` / `12.2.3` were absent from `PATH`), Docker Desktop was unavailable (`docker compose` not tested, `BLOCKED_ENVIRONMENT`), and `npm audit` did not complete before timeout.

None of these internal items require production credentials or external repositories to resolve. Live connectors, production policy activation, real identity resolution, and domain enforcement remain **deliberately deferred (`DEFERRED_EXTERNAL`)**.

---

## 2. Service End-Term Goal and Non-Goals

### End-Term Goal

Provide one independently deployable NestJS/TypeScript modular monolith (backed by PostgreSQL via Prisma) that acts as Chalant's centralized moderation authority:

- Receives minimized, versioned, idempotent report projections from source services.
- Manages central moderation cases, reference-only evidence links, and immutable audit trails.
- Orchestrates provider-neutral, bounded assessments and deterministic versioned policy evaluations, keeping allegations, assessments, findings, decisions, appeals, and enforcement operations distinct.
- Coordinates authorized enforcement operations with owning services via idempotent commands, generation/revision fencing, receipts, and reconciliation.
- Supports independent appeals and non-dispatching shadow/rollout verification before any authority transfer.

### Explicit Non-Goals

- **Not a content or identity store**: Moderation does not own source content bodies, user profiles, group memberships, blocks/mutes, or canonical account lifecycles.
- **Not a domain executor**: Moderation never mutates Community, Chat, Messaging, Realtime, or Home Feed state directly; owning services validate scope/version, apply effects, and return receipts.
- **Not a speculative distributed pipeline**: No mandatory Redis, Kafka, vector database, Kubernetes, paid LLM APIs, custom model training, or GPU inference workers.
- **Not production-authorized**: No live source consumption, active production policies, real identity resolution, or real enforcement is authorized by this standalone foundation.

---

## 3. Current Architecture and Ownership-Boundary Assessment

### Repository & Provenance Baseline (`VERIFIED_NOW`)

- **Branch / HEAD**: `master`, no commits (`fatal: your current branch 'master' does not have any commits yet`), all project files untracked.
- **MOD-0 / MOD-0R Package**: `Moderation-Handoff-Review/Chalant-Moderation-Handoff/audit/Original-audit-index.md` and `Chalant-MOD-0R-Architecture-Handoff.md` (MOD0R-01 through MOD0R-10) are present and classified `SOURCE_ONLY`. The original twelve individual `MOD0-00` through `MOD0-11` reports are absent (0/12); their contents were not inferred.

### Service Boundary Compliance (`SOURCE-VERIFIED`)

| Boundary Rule | Assessment | Evidence |
| --- | --- | --- |
| Central cases, assessments, findings, decisions, appeals, enforcement coordination | **Compliant** | Distinct modules in `src/modules/{cases,decisioning,policy,appeals,enforcement,shadow}` and distinct PostgreSQL tables in `prisma/schema.prisma`. |
| Source services retain content, membership, access control, identity, execution | **Compliant** | No source-domain tables or execution drivers; `EnforcementModule` uses inert `SYNTHETIC_ENFORCEMENT_ADAPTER_REGISTRY` test doubles; `ContextModule` defaults to `DenyAllSyntheticContextAuthorization` and `UnavailableSyntheticContextSource`. |
| Authorized, purpose-bounded, minimized context | **Compliant** | `SyntheticContextAccess` (`src/modules/context/application/synthetic-context-access.ts`), `ServiceAccessGuard` (`src/modules/service-auth/service-access.guard.ts`), `SyntheticConnectorService` (`src/modules/local-integrations/synthetic-connector.service.ts`) enforce RSA >= 2048 signed workload tokens, grants, and audit-before-access. |
| Source-specific adapters addable without moving source data into Moderation | **Compliant** | `connector-contract.ts` and `source-report.contract.ts` accept only opaque references, scope IDs, and optional revisions; no message bodies or reporter identities. |

### Internal Boundary Blurs & Violations (`SOURCE-VERIFIED`)

1. **`src/modules/shadow/application/synthetic-shadow.service.ts`**: Injects `PrismaService` directly in the application layer and queries `syntheticDecisionRecord` / `syntheticShadowProposal` instead of using an application repository port.
2. **`src/modules/shadow/application/synthetic-rollout.service.ts`**: Imports concrete `PrismaSyntheticRolloutRepository` from `../infrastructure/prisma-synthetic-rollout.repository.js` instead of an abstract port token.
3. **`src/modules/service-auth/service-access.guard.ts`**: Co-locates `ServiceAccessAuditRepository` (importing `PrismaService`) inside the HTTP guard file.
4. **`src/modules/local-integrations/`**: `local-source-inbox.repository.ts` and `transport-receipts.service.ts` directly import `PrismaService` without an `application/` vs `infrastructure/` layer separation.
5. **`src/modules/policy/http/synthetic-policy-admin.controller.ts`**: Imports `LocalSyntheticCaseAuthGuard` and `RequestWithSyntheticPrincipal` from `../../cases/http/local-synthetic-auth.js`, coupling policy HTTP auth to the `cases` module.
6. **`src/modules/local-integrations/synthetic-connector.service.ts`**: Hardcodes `role: "SYNTHETIC_ADMIN"` when delegating `community` track calls to `SyntheticCommunityReportIntakeService.accept`.

---

## 4. M0–M12 Requirement-to-Evidence Matrix

Status legend: `VERIFIED_NOW` (executed and passed in this audit), `REPORTED_PRIOR` (recorded in prior acceptance docs, not rerun here), `SOURCE_ONLY` (code/MOD-0R inspection only), `PARTIAL`, `BLOCKED`, `DEFERRED_EXTERNAL`.

| ID | Intended Capability | Implementation Location | Tests Exercising It | Test Type | Prior Acceptance Evidence (Rerun?) | Status | Remaining Internal Gap / Future Dependency |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **M0** | Audit & architecture baseline (MOD-0/MOD-0R) | `docs/architecture.md`, `Moderation-Handoff-Review/.../audit/` | N/A | Source audit | `MOD-0-Initial-Audit-Summary.md`, `MOD0R-01`–`10` (No) | `SOURCE_ONLY` | Original 12 `MOD0-00`–`11` files missing; source claims unverified at runtime. |
| **M1** | Central moderation authority; immutable, idempotent decision history & linked correction | `src/modules/decisioning/application/synthetic-decision-workflow.service.ts`, `prisma-synthetic-decision.repository.ts` | `test/decision-repository.spec.ts`, `test/authenticated-workflow.spec.ts`, `scripts/decision-db-smoke.ts`, `scripts/connected-workflow-db-smoke.ts` | Unit + Nest app + DB-backed + loopback runtime | `connected-workflow-auth-2026-12-16.md`, `local-handoff-reconciliation-2026-12-18.md` (**Rerun: Yes**) | `VERIFIED_NOW` (local synthetic) | Production decision authority & domain handoff are `DEFERRED_EXTERNAL`. |
| **M2** | Bounded typed extensibility & versioned contracts (`1.0`) | `src/modules/domain-contracts/domain/contracts.ts`, `extension-registry.ts`, `src/modules/decisioning/domain/contracts.ts` | `test/phase1-domain.spec.ts`, `test/decision-pipeline.spec.ts`, `test/vertical-slice.spec.ts` | Unit + Contract + Nest app | `m1-m4-deep-implementation-2026-12-14.md` (**Rerun: Yes** for unit/app) | `PARTIAL` | In-memory extension registry verified; no persisted extension lifecycle. Cross-service compatibility is `DEFERRED_EXTERNAL`. |
| **M3** | Composable versioned policies, safe activation/rollback, scope precedence & conflict outcomes | `src/modules/policy/application/policy-management.service.ts`, `prisma-policy.repository.ts`, `policy-precedence.ts`, `decision-pipeline.ts` | `test/policy-management.spec.ts`, `test/decision-pipeline.spec.ts`, `scripts/policy-db-smoke.ts`, `scripts/core-engine-db-smoke.ts` | Unit + DB-backed | `community-policy-local-2026-12-16.md`, `internal-phase-2-core-engine-2026-12-18.md` (**Rerun: Yes**) | `VERIFIED_NOW` (local `TEST_ONLY`) | `POLICY_ACTIVATION_ENABLED` remains false; real taxonomy & activation are `DEFERRED_EXTERNAL`. |
| **M4** | Federated purpose-bound minimal context; auth before read; provenance/stale/incomplete states | `src/modules/context/application/synthetic-context-access.ts`, `context.module.ts`, `local-synthetic-context.ts` | `test/synthetic-context-access.spec.ts`, `test/context-module.spec.ts`, `scripts/connected-workflow-db-smoke.ts`, `scripts/core-engine-db-smoke.ts` | Unit + Nest app + DB-backed | `internal-phase-2-core-engine-2026-12-18.md` (**Rerun: Yes**) | `VERIFIED_NOW` (local synthetic) | No real source adapter; source field/privacy approvals are `DEFERRED_EXTERNAL`. |
| **M5** | Provider-neutral assessment, uncertainty, timeouts/failures & resource bounds | `src/modules/decisioning/application/decision-pipeline.ts`, `test-only-deterministic-assessment.provider.ts` | `test/assessment-evidence.spec.ts`, `test/decision-pipeline.spec.ts`, `scripts/core-engine-db-smoke.ts` | Unit + DB-backed | `m5-m7-implementation-2026-12-14.md`, `internal-phase-2-core-engine-2026-12-18.md` (**Rerun: Yes**) | `VERIFIED_NOW` (local `TEST_ONLY`) | Production classifiers, quality targets & assessment modes are `DEFERRED_EXTERNAL`. |
| **M6** | Reference-only evidence integrity; distinct assessment, finding, decision & correction | `src/modules/decisioning/domain/evidence-integrity.ts`, `prisma-synthetic-decision.repository.ts`, `prisma/schema.prisma` (`SyntheticFindingRecord`) | `test/assessment-evidence.spec.ts`, `scripts/case-db-smoke.ts`, `scripts/core-engine-db-smoke.ts`, `scripts/case-connectors-db-smoke.ts` | Unit + DB-backed | `internal-phase-3-cases-connectors-2026-12-18.md` (**Rerun: Yes**) | `VERIFIED_NOW` (local synthetic) | Product evidence sufficiency, retention & legal-hold rules are `DEFERRED_EXTERNAL`. |
| **M7** | Idempotent report intake, central cases, retries, leases, reconciliation & restart recovery | `src/modules/cases/`, `src/modules/local-integrations/` (`local-source-workflow.service.ts`, `local-source-inbox.repository.ts`) | `test/community-report-intake.spec.ts`, `test/local-integrations.spec.ts`, `scripts/community-inbox-db-smoke.ts`, `scripts/local-integrations-db-smoke.ts` | Unit + Nest app + DB-backed + restart | `local-handoff-reconciliation-2026-12-18.md` (**Rerun: Yes**; paired Chat/Community scripts **Not rerun**) | `VERIFIED_NOW` (Moderation receiver); `REPORTED_PRIOR` (paired) | Source-owned outboxes & live consumers are `DEFERRED_EXTERNAL`. |
| **M8** | Durable idempotent enforcement coordination, receipts, partial/stale outcomes & reconciliation | `src/modules/enforcement/application/enforcement.service.ts`, `prisma-enforcement.repository.ts` | `test/enforcement.spec.ts`, `scripts/enforcement-db-smoke.ts` | Unit + DB-backed | `phase-3-acceptance.md`, `internal-phase-4-local-2026-12-18.md` (**Rerun: Yes**) | `VERIFIED_NOW` (inert adapters) | `SYNTHETIC_ENFORCEMENT_ENABLED` defaults off; domain adapters & real receipts are `DEFERRED_EXTERNAL`. |
| **M9** | Scoped pseudonymous identity, default-deny & audit-before-resolution | `src/modules/identity/application/identity-resolution.ts`, `identity.module.ts`, `prisma-synthetic-identity-audit.ts` | `test/identity-resolution.spec.ts`, `scripts/synthetic-readiness-db-smoke.ts` | Unit + DB-backed | `community-decision-context-identity-2026-12-15.md`, `internal-phase-4-local-2026-12-18.md` (**Rerun: Yes**) | `PARTIAL` | `PrismaSyntheticIdentityAudit` is not wired in `IdentityModule` default; keyed derivation & resolver are `DEFERRED_EXTERNAL`. |
| **M10** | Independent appeals, reviewer separation & pending corrective receipts | `src/modules/appeals/application/synthetic-appeal-management.service.ts`, `prisma-synthetic-appeal.repository.ts` | `test/appeals-shadow.spec.ts`, `scripts/appeal-db-smoke.ts` | Unit + DB-backed | `internal-phase-4-local-2026-12-18.md` (**Rerun: Yes**) | `VERIFIED_NOW` (local synthetic) | Reviewer authority, eligibility & real corrective receipts are `DEFERRED_EXTERNAL`. |
| **M11** | Modular NestJS/PostgreSQL/Prisma service, health/readiness, migrations & config gates | `src/app.module.ts`, `src/main.ts`, `src/config/environment.ts`, `src/modules/health/`, `prisma/migrations/` | `test/config.spec.ts`, `test/health.spec.ts`, `test/http.spec.ts`, `test/db-safety.spec.ts`, `scripts/db-smoke.ts` | Unit + Nest app + DB-backed | `phase-0-acceptance.md`, `internal-phase-5-local-2026-12-18.md` (**Rerun: Yes**) | `PARTIAL` | `moderation_app` owns schema (no separate migration-owner vs DML-only runtime role); Docker Compose not tested (`BLOCKED_ENVIRONMENT`). |
| **M12** | Shadow simulation (non-dispatching), rollout comparison rehearsal & rollback | `src/modules/shadow/domain/shadow-simulation.ts`, `synthetic-shadow.service.ts`, `synthetic-rollout.service.ts` | `test/appeals-shadow.spec.ts`, `test/synthetic-rollout.spec.ts`, `scripts/synthetic-readiness-db-smoke.ts`, `scripts/core-engine-db-smoke.ts` | Unit + DB-backed | `internal-phase-4-local-2026-12-18.md`, `internal-phase-5-local-2026-12-18.md` (**Rerun: Yes**) | `VERIFIED_NOW` (local simulation) | Shadow application code directly touches `PrismaService` / concrete repo; live parity & cutover are `DEFERRED_EXTERNAL`. |

---

## 5. PostgreSQL and Persistence Correctness Findings

- **Schema & Ownership (`SOURCE-VERIFIED`)**: `prisma/schema.prisma` cleanly models separate tables for `policy_*`, `synthetic_case*`, `synthetic_decision_record`, `synthetic_assessment_record`, `synthetic_finding_record`, `synthetic_shadow_proposal`, `synthetic_enforcement_*`, `synthetic_community_report_inbox*`, `synthetic_local_source_inbox*`, `synthetic_transport_*`, `synthetic_appeal_*`, `synthetic_rollout_*`, `service_access_audit`, and `synthetic_identity_access_audit`. All foreign keys use `ON DELETE RESTRICT`.
- **Uniqueness, Check Constraints & Immutability (`VERIFIED_NOW` via 27 migrations + `test:db`)**:
  - Partial unique index `policy_version_state_one_active_per_policy_key` enforces at most one `ACTIVE` version per policy.
  - Composite unique keys enforce idempotency: `(caller_ref, subject_ref, source_ref, idempotency_key)` on decisions; `(source, report_ref)` on local source inbox; `(operation_ref, generation, instance_ref, outcome)` on transport receipts; `(rehearsal_ref, request_ref)` and `(rehearsal_ref, revision)` on rollout events.
  - SQL `BEFORE UPDATE OR DELETE` triggers enforce append-only immutability on `policy_definition`, `policy_version`, `policy_audit_event`, `synthetic_case_audit_event`, `synthetic_enforcement_receipt`, `synthetic_enforcement_audit`, `synthetic_community_report_inbox_event`, `synthetic_appeal_audit_event`, `service_access_audit`, `synthetic_local_source_inbox_event`, `synthetic_transport_receipt`, `synthetic_rollout_event`, `synthetic_identity_access_audit`, `synthetic_finding_record`, and `synthetic_shadow_proposal`.
  - State-transition triggers and `CHECK` constraints enforce valid lifecycle transitions, hex SHA-256 hashes, positive audit sequences, and lease/retry consistency.
- **Transactions, Advisory Locks & Restart Recovery (`VERIFIED_NOW`)**:
  - Repositories wrap multi-table mutations in `prisma.$transaction(...)` with `pg_advisory_xact_lock` where concurrent replay/fencing is required (e.g., `SyntheticShadowService`, `PrismaCommunityReportInboxRepository`, `LocalSourceInboxRepository`).
  - `connected-workflow-db-smoke.ts` and `local-integrations-db-smoke.ts` verify persistence across application restart and reconnect.
- **Migrations (`VERIFIED_NOW`)**:
  - All 27 migrations in `prisma/migrations/` replayed cleanly from empty on disposable PostgreSQL 18.6 (`moderation_audit_validation`), and `prisma migrate status` reported `Database schema is up to date!`.
  - Note: Upgrade-path preservation (26 → 27) was not rerun in this audit (`REPORTED_PRIOR` in `internal-phase-5-local-2026-12-18.md`).
- **Credentials, Pool & TLS (`SOURCE-VERIFIED`, Internal Blocker)**:
  - `PrismaService` (`src/infrastructure/database/prisma.service.ts`) configures `PrismaPg` with `connectionTimeoutMillis: 5_000`, `options: "-c timezone=UTC"`, and `max: 5`.
  - `docker/postgres/init/01-create-app-role.sh` creates `moderation_app` (non-superuser) as the **owner** of `moderation_dev` and `moderation_shadow`. Runtime DML-only credentials are not yet separated from migration-owner DDL credentials, and TLS is not configured for non-local environments.

---

## 6. Local Runtime and Verification Status

### Checks Rerun and Passed During This Audit (`VERIFIED_NOW`)

Environment: Windows, Node `v26.8.1`, npm `11.4.1`, disposable PostgreSQL `18.6` (`pg_ctl` on `127.0.0.1:56429`, database `moderation_audit_validation`, role `moderation_app`, stopped and deleted after verification).

| Command | Outcome | Scope / Notes |
| --- | --- | --- |
| `npm run format:check` | **PASS** | Prettier check across `src/`, `test/`, `scripts/`, config files. |
| `npm run lint` | **PASS** | ESLint across `src`, `test`, `scripts`, `prisma.config.ts`. |
| `npm run typecheck` | **PASS** | `tsc --noEmit -p tsconfig.build.json`. |
| `npm run prisma:validate` | **PASS** | Prisma 7.10.1 schema validation. |
| `npm run build` | **PASS** | `prisma generate` + `tsc -p tsconfig.build.json`. |
| `npm test` | **PASS (116/116)** | All 25 test files (`tsx --test`), 0 failed, 0 skipped. |
| `npm run prisma:migrate:deploy` | **PASS (27/27)** | Applied all 27 migrations from empty on disposable PostgreSQL 18.6. |
| `npm exec -- prisma migrate status` | **PASS** | Confirmed 27 migrations applied and schema up to date. |
| `npm run test:db` | **PASS (12/12)** | All 12 DB smoke scripts passed, including `connected-workflow-db-smoke.ts` (Nest loopback startup + restart replay) and `case-connectors-db-smoke.ts`. |

### Prior Checks Not Rerun (`REPORTED_PRIOR`) and Blocked Checks (`BLOCKED_ENVIRONMENT`)

- `docker compose up -d postgres`: **`BLOCKED_ENVIRONMENT`** — Docker Desktop daemon (`//./pipe/dockerDesktopLinuxEngine`) was unavailable.
- `npm audit --audit-level=high`: **Not completed** (timed out/hung waiting on registry in this session); **`REPORTED_PRIOR`** as 0 vulnerabilities in `internal-phase-5-local-2026-12-18.md`.
- `npm run test:chat-paired` and `npm run test:community-policy-paired`: **`REPORTED_PRIOR`** (depend on external/paired fixtures).
- 26 → 27 upgrade migration preservation check: **`REPORTED_PRIOR`** in `internal-phase-5-local-2026-12-18.md`.
- Pinned Node `24.24.0` / npm `12.2.3` execution: Not installed on `PATH` (audit ran on `v26.8.1` / `11.4.1`).

---

## 7. Future Integration Matrix

| Track | Evidenced Source Surfaces | Existing Moderation-Side Contract / Interface | Needed Source-Owner / Adapter Work | Unknowns (Source Unavailable / Unverified) | Required Approvals | Status |
| --- | --- | --- | --- | --- | --- | --- |
| **1. Community** | `MOD0R-04`, `community-synthetic-handoff.md`: outbox event (`eventId`, `eventType`, `version`, `occurredAt`, `sourceService`, `reportId`, `communityId`, `reporterId`, `reason`, `priority`). | `SyntheticCommunityReportIntakeService`, `PrismaCommunityReportInboxRepository`, `SyntheticConnectorService` (`community` track). | Durable consumer/outbox wire contract, entity revision semantics, acknowledgement & retry ownership, Community enforcement/receipt adapter. | Live Kafka/broker topology & runtime delivery behavior (`REPORTED_PRIOR` used test HTTP). | Community, Product, Privacy, Security, Operations. | `BLOCKED_ON_APPROVAL` (Contract proposed) |
| **2. Chat Backend — Anonymous Chat** | `MOD0R-01`, `priority-5-local.md`: `anon-chat.gateway.ts`, `reporting/report.service.ts` (currently includes participant identities & triggers session termination). | `SyntheticConnectorService` (`anonymous-chat` track), `LocalSourceInboxRepository`, `source-report.contract.ts`. | New side-effect-free minimized report outbox with opaque session/message refs & report-time revision; do not reuse existing terminating report path. | Runtime behavior of flagged-message population & committed vs noncommitted room visibility (`MOD0R-01`). | Chat, Product, Privacy, Security. | `BLOCKED_ON_APPROVAL` (Contract proposed) |
| **3. Chat Backend — Normal DM** | `MOD0R-01`, `MOD0R-09`, `priority-5-local.md`: `chat-backend/services/report.service.ts`, `report.repository.ts` (no automated scanner on traced send path). | `SyntheticConnectorService` (`normal-dm` track), `LocalSourceInboxRepository`. | Transactional source outbox, report-time message revision & scope binding; preserve user blocks/mutes. | Full paired Chat server runtime & outbox delivery guarantees. | Chat, Product, Privacy (proactive DM scanning remains prohibited). | `BLOCKED_ON_APPROVAL` (Contract proposed) |
| **4. Chat Backend — Normal Group Chat** | `MOD0R-01`, `MOD0R-09`, `priority-5-local.md`: `report.service.ts`, `group-message.service.ts` (calls anon-derived providers with zeroed strike snapshot). | `SyntheticConnectorService` (`normal-group` track), `LocalSourceInboxRepository`. | Current group authorization, message revision binding, transactional outbox, platform vs group-governance boundary. | Full paired Chat server runtime & group-mute/governance reconciliation. | Chat, Group Governance, Product, Privacy. | `BLOCKED_ON_APPROVAL` (Contract proposed) |
| **5. Home Feed** | **None evidenced** in Moderation repo or MOD-0/MOD-0R audit package. | None specific to Home Feed (`connector-contract.ts` has no `home-feed` track). | Full discovery audit of Home Feed surfaces (posts/items/reports/visibility), minimized report contract, revision semantics, and action/receipt adapter. | Entire Home Feed domain model, content types, reporting surface, and runtime. | Home Feed owner, Product, Privacy, Security, Operations. | `NOT_STARTED` |
| **6. Community Messaging** | `MOD0R-05`, `priority-5-local.md`: `apps/messaging-service/src/messaging/messaging.service.ts` (message persistence exists; no suitable message-report producer found). | `SyntheticConnectorService` (`community-messaging` track), `LocalSourceInboxRepository`. | Distinct authenticated message-report command, channel scope authorization, message revision binding, transactional outbox & canonical correction adapter. | Exact Messaging-to-Community governance boundary & broker config. | Messaging, Community, Product, Privacy, Security. | `BLOCKED_ON_APPROVAL` (Contract proposed) |
| **7. Realtime** | `MOD0R-05`, `priority-5-local.md`: `apps/realtime-service/src/realtime/ban-enforcement-event.consumer.ts` (tied to ban with community/user IDs). | `SyntheticTransportReceipts`, `SyntheticConnectorService` (`realtime` track), `SyntheticTransportExpectation`/`Receipt` tables. | Minimized owner-operation & instance receipt semantics (transport delivery must not be treated as domain state change). | Live WebSocket/gateway eviction & multi-instance roster behavior. | Realtime, Domain Owners, Operations. | `BLOCKED_ON_APPROVAL` (Contract proposed) |
| **8. Auth/Profile** | `priority-5-local.md`: `libs/auth/src/services/service-token-signer.ts` (Auth). Profile source unavailable in MOD-0/MOD-0R. | `ServiceIdentityService`, `ServiceAccessGuard`, `IdentityModule` (`IdentityResolutionService` default-deny), `SyntheticConnectorService` (`auth-profile` `CHECK_WORKLOAD`). | Approved issuer, audience, key rotation/revocation, workload grants; separate justified purpose & resolver contract if exceptional identity resolution is ever enabled. | Live Auth key rotation; entire Profile repository/API surface. | Auth, Profile, Privacy, Security. | `BLOCKED_ON_APPROVAL` (Workload check `CONTRACT_READY` locally; Profile `NOT_STARTED`) |

---

## 8. Standalone Moderation Service Handoff Readiness Score

This score measures **standalone, connector-ready Moderation service readiness** using the fixed weights below. Deferred external integrations, production approvals, and deployment are **not** penalized.

| Category | Weight | Subcriteria & Evidence | Achieved / Possible | Category % | Weighted Contribution |
| --- | ---: | --- | ---: | ---: | ---: |
| **1. Core requirement completeness** | 20% | C1.1 Policy lifecycle/precedence/conflict (`2/2`); C1.2 Assessment/uncertainty/evidence/findings (`2/2`); C1.3 Intake/cases/idempotency/recovery (`2/2`); C1.4 Enforcement/appeals/shadow (`2/2`); C1.5 M2 persisted extension lifecycle absent & M9 audit adapter unwired/derivation deferred (`1/2`). | **9.0 / 10** | 90.00% | **18.00%** |
| **2. Architecture, module boundaries & connector-contract readiness** | 20% | C2.1 Modular monolith (`1.5/2` — minor boundary blurs in `shadow`, `service-auth`, `local-integrations`, `policy` guard import); C2.2 Ownership boundary (`2/2`); C2.3 7-track connector contracts (`2/2`); C2.4 Default-deny ports (`2/2`); C2.5 Clean-room no Redis/Kafka/GPU (`2/2`). | **9.5 / 10** | 95.00% | **19.00%** |
| **3. Database/schema/migration/persistence correctness** | 20% | C3.1 FKs/uniques/checks (`2/2`); C3.2 SQL immutability & transition triggers (`2/2`); C3.3 Transactions, advisory locks & restart recovery (`2/2`); C3.4 27 migrations replay cleanly from empty (`2/2`); C3.5 `moderation_app` still owns schema DDL rather than DML-only (`1/2`). | **9.0 / 10** | 90.00% | **18.00%** |
| **4. Local runtime & automated verification** | 20% | C4.1 Static checks + build (`2/2`); C4.2 `npm test` 116/116 (`2/2`); C4.3 `npm run test:db` 12/12 on PG 18.6 (`2/2`); C4.4 Node `v26.8.1` vs pinned `24.24.0` & Docker unavailable (`1/2`); C4.5 `npm audit` timed out & paired smokes `REPORTED_PRIOR` (`1/2`). | **8.0 / 10** | 80.00% | **16.00%** |
| **5. Security & privacy controls** | 10% | C5.1 Default-deny, RSA service-auth, audit-before-access (`2/2`); C5.2 Production-disabled & loopback gates (`2/2`); C5.3 Minimization, Helmet, log redaction (`2/2`); C5.4 Retention/legal-hold disabled (`2/2`); C5.5 DB DDL/DML role separation & `IdentityModule` default audit wiring (`1/2`). | **9.0 / 10** | 90.00% | **9.00%** |
| **6. Handoff documentation & reproducibility** | 10% | C6.1 Architecture/domain/open-decisions (`2/2`); C6.2 Connector & track docs (`2/2`); C6.3 Local setup & runnable checks (`1.5/2`); C6.4 No Git `HEAD` commit / all files untracked (`0/2`); C6.5 Scorecards & tracker reconciled (`2/2`). | **7.5 / 10** | 75.00% | **7.50%** |
| **Total Standalone Handoff Score** | **100%** | | **52.0 / 60** | | **87.50%** |

**Result: `87.50%`** (below the `90%` unconditional handoff-ready threshold, matching `CONDITIONALLY_READY`).

---

## 9. Historical Scores, Discrepancies, and Authoritative Files

Three distinct scoring systems exist in the repository; none are erased:

1. **Legacy M1–M12 Capability Scorecard (`docs/implementation-scorecard.md`)**: **545 / 12 = 45.42%** overall (M1–M7: **307.5 / 7 = 43.93%**). Measures full production capability including live runtime, formal security/privacy approvals, operations, and owner acceptance. Earlier dated entries (`41.25%`, `42.08%`, `43.75%`, `44.58%`) reflect historical milestones before M1/M3 test credits. **Authoritative for overall production/integration capability progress.**
2. **Internal Integration-Readiness Rubric (`docs/integration-readiness.md`)**: **88.65%** (updated from `81.15%` and `87.81%`). Measures 24 fixed internal synthetic requirements across I/T/P/S/D dimensions. **Authoritative for the 24-requirement internal Phase 2–5 rubric.**
3. **Standalone Moderation Service Handoff Readiness Score (this audit, `2026-12-19`)**: **87.50%**. Measures standalone handoff readiness across 6 weighted engineering categories using only evidence directly verified in this audit.

---

## 10. Internal Blockers Ranked by Risk and Effort

| Rank | Blocker | Risk | Effort | Evidence / Fix |
| --- | --- | --- | --- | --- |
| 1 | **No Git `HEAD` / untracked baseline** | High | Low | `git status` shows `master` with no commits. Initialize an authorized baseline commit so receiving engineers can branch and diff. |
| 2 | **Migration-owner vs DML-only runtime DB role** | Medium | Medium | `docker/postgres/init/01-create-app-role.sh` grants `moderation_app` database/schema ownership. Separate `moderation_migrator` (DDL) from `moderation_app` (DML-only) before shared/authenticated-admin use. |
| 3 | **Module-boundary blurs (`shadow`, `service-auth`, `local-integrations`, `policy`)** | Medium | Low–Medium | Extract `SyntheticShadowRepository` & `SyntheticRolloutRepository` ports in `shadow/application/`; move `ServiceAccessAuditRepository` to `service-auth/infrastructure/`; separate `local-integrations` ports; decouple `SyntheticPolicyAdminController` from `cases` HTTP guard. |
| 4 | **`IdentityModule` default audit adapter & M2b persistence** | Low | Low | Wire `PrismaSyntheticIdentityAudit` into `IdentityModule` (keeping `DenyAllIdentityResolutionAuthorization` and `UnavailableIdentityResolver`); optionally persist `ExtensionRegistry` metadata if needed. |
| 5 | **Toolchain / Docker parity** | Low | Low | Verify `docker compose up -d postgres` and `npm audit` on pinned Node `24.24.0` / npm `12.2.3` in an environment with Docker Desktop and registry access. |

---

## 11. Future External Dependencies and Owner Steps

1. **Community**: Approve minimized report projection fields, outbox delivery/acknowledgement contract, and entity revision semantics; implement Community-side outbox/relay and enforcement receipt handler.
2. **Chat Backend (Anonymous, DM, Group)**: Create side-effect-free minimized report outbox for Anonymous Chat (no participant IDs, no auto-termination); add transactional outbox and report-time message revision binding for DM and Group Chat; obtain Privacy approval before any assessment mode.
3. **Home Feed**: Conduct a `MOD-0`-style source discovery audit of Home Feed surfaces, define minimized report/context contracts, and add a `home-feed` track to `connector-contract.ts`.
4. **Community Messaging**: Define authenticated message-report producer, channel scope authorization, and canonical message correction/receipt contract with Community and Messaging owners.
5. **Realtime**: Define minimized operation/instance receipt contract (distinct from domain state confirmation).
6. **Auth/Profile**: Approve workload issuer, audience, key rotation/revocation, and grants; keep Profile identity resolution disabled unless Privacy/Security/Product approve a specific purpose.
7. **Product / Trust & Safety / Privacy / Operations**: Approve prohibited-conduct taxonomy, policy activation rules, evidence retention/deletion/legal-hold rules, reviewer/appeal authority, and deployment/secrets/backup runbooks.

---

## 12. Handoff Checklist and Recommended Next Task

### Handoff Checklist

- [x] Core NestJS modular monolith compiles, lints, formats, and passes 116/116 unit/app tests.
- [x] All 27 Prisma migrations replay cleanly from empty on PostgreSQL 18.6; 12/12 DB smoke scripts pass.
- [x] Default-deny auth, production-disabled synthetic gates, and loopback-only guards verified.
- [x] 7-track synthetic connector facade (`SyntheticConnectorService`) documented and DB-verified.
- [ ] Authorized initial Git commit (`HEAD`) created on `master`.
- [ ] Separate migration-owner vs DML-only runtime PostgreSQL roles configured.
- [ ] `shadow` / `service-auth` / `local-integrations` / `policy` module-boundary cleanups completed.
- [ ] Docker Compose + pinned Node `24.24.0` + `npm audit` verified in target dev environment.

### Recommended Next Implementation Task

**Create the authorized baseline Git commit, separate the PostgreSQL migration-owner and DML-only runtime roles, and clean up the `shadow`/`policy`/`local-integrations` module-boundary imports** — this resolves the remaining internal blockers and moves the standalone handoff score above 90% before connector-specific work begins.
