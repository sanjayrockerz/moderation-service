# Requirements and domain model

**Authority:** approved M1–M12 and functional families POL, CTX, INT, DEC, CASE, ENF, PRIV, APL and SYS in the handoff. Entities below are logical proposals, not an approved schema.

## Product and system requirements

- A centralized platform authority owns platform policy, final decisions, cases and appeals (M1, M3, M7, M10); domain services retain canonical content, access, governance, user controls and execution.
- Support typed content, interaction, behavior, individual actor and collective entity extensions; do not collapse them into one universal score (M2, M6).
- Use only purpose-authorized, minimum federated context. Record provenance, freshness, completeness and unavailable context (M4, CTX).
- Normalized assessment contracts declare supported version `1.0`; unsupported versions and undeclared fields are rejected. Domain extensions still require a registered namespace/version validator; no production extension registrations are supplied.
- Combine deterministic rules, appropriate pretrained CPU-compatible classifiers, contextual logic and human review as warranted. Represent uncertainty; do not mandate paid inference, custom training or GPU (M5, INT).
- Separate allegations, assessment findings, policy decisions, enforcement commands and observed owner effects. Preserve history and bind decisions to subject/revision and policy version (M6, DEC).
- Persist idempotent report intake and central cases while evidence remains source-owned or referenced under an approved purpose/retention rule (M7, CASE, PRIV).
- Track command acceptance separately from effect application. Require explicit owner receipts and recoverable reconciliation (M8, ENF, SYS).
- Use scoped pseudonymous identity and controlled resolution; no unrestricted correlation or global account sanction without verified authority (M9, PRIV).
- Appeals receive independent review; reversal does not erase history and does not guarantee restoration (M10, APL).
- Migrate incrementally. Shadow assessment cannot enforce; transfer authority only after parity, privacy, rollback and owner acceptance gates (M12).

## Proposed logical records

| Record               | Minimum semantics                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------------- |
| SubjectRef           | Service, typed kind, scoped identifier, optional authoritative revision/generation                            |
| ContextSnapshot      | Purpose, source, version/time, authorization reference, allowed fields, completeness/freshness                |
| Assessment           | Subject/revision, category findings, uncertainty, provider/rule version, provenance, completeness             |
| PolicyVersion        | Immutable version, applicability, rules, activation/supersession and governance reference                     |
| SourceReportRef      | Source report ID, allegation classification, idempotency reference, handoff status, evidence refs             |
| Case                 | Related subjects/reports/signals, status, reviewer assignment, findings and audit references                  |
| EvidenceRef          | Source, purpose, provenance, authorization, access constraints and retention/deletion state                   |
| Decision             | Immutable policy version, subject/revision, outcome/scope/expiry, rationale, authority and review requirement |
| EnforcementOperation | Decision, owner, authorized action, target revision/generation, idempotency and required effects              |
| EnforcementReceipt   | Operation, owner, observed effect, applied version, time and outcome                                          |
| Appeal               | Decision reference, eligibility, independent reviewer, grounds, outcome and correction status                 |
| AuditRecord          | Actor/service, action, reference, time, reason and minimal data                                               |

## Invariants

- A report is an allegation; report volume or classifier confidence is not proof or severity.
- Assessment is not a policy decision. Policy finding is not enforcement.
- Unknown history/context is not zero history and does not imply guilt or innocence.
- Every decision binds to an attributable policy version and relevant subject revision.
- A reversal or correction appends history; it does not erase the original decision.
- Accepted command is not confirmed application. Unconfirmed, partial and stale outcomes remain visible.
- No generalized ban or universal content lifecycle; owner-specific effects retain domain semantics.
- Local governance and user-directed blocks/mutes/preferences remain distinct from platform findings.

## Unresolved requirements

Conduct taxonomy, contextual rules, private DM mode, sanctions, reviewer authority, appeal eligibility/deadlines, notices, retention/deletion and availability posture require product, privacy, Trust & Safety and domain-owner decisions. No such values are inferred here; see [open decisions](open-decisions.md).

## M1–M4 synthetic implementation trace (2026-12-14)

These stable IDs trace the local-only vertical slice. In-process synthetic tests do not establish source integration, product approval or production authorization. `M1-SYN-04` adds a separately verified PostgreSQL persistence path.

| Requirement ID | Implemented behavior                                                                                                                                                                        | Evidence                                                                                                                                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1-SYN-01      | Composition accepts a strict request and caller comes from the authenticated local principal, not request payload                                                                           | `src/modules/decisioning/application/synthetic-decision-workflow.service.ts`; `test/vertical-slice.spec.ts` — actual Nest application composition, invalid content/identity payloads                                 |
| M1-SYN-02      | Decision, assessment summary and metadata audit are separate repository records; identical scoped key replays, changed input conflicts, correction appends a linked record                  | `src/modules/decisioning/application/decision.repository.ts`; `src/modules/decisioning/infrastructure/test-only-in-memory-decision.repository.ts`; `test/decision-repository.spec.ts`                                |
| M1-SYN-03      | History query is caller- and subject-scoped and returns no context payload                                                                                                                  | `test/vertical-slice.spec.ts`; `test/decision-repository.spec.ts`                                                                                                                                                    |
| M1-SYN-04      | Synthetic decisions, assessment summaries and append-only audit persist in PostgreSQL with scoped idempotency, replay/conflict, linked correction and immutable history                     | `src/modules/decisioning/infrastructure/prisma-synthetic-decision.repository.ts`; `prisma/schema.prisma`; `prisma/migrations/20261214183000_synthetic_decision_ledger/migration.sql`; `scripts/decision-db-smoke.ts` |
| M2-SYN-01      | Only declared contract version `1.0` is accepted; request and nested extension/provider records reject undeclared fields                                                                    | `src/modules/domain-contracts/domain/contracts.ts`; `src/modules/decisioning/domain/contracts.ts`; `test/phase1-domain.spec.ts`; `test/decision-pipeline.spec.ts`; `test/vertical-slice.spec.ts`                     |
| M2-SYN-02      | Extensions require an allowlisted owner plus explicit namespace/version validator; owner mismatch and unknown extension reject                                                              | `src/modules/domain-contracts/domain/extension-registry.ts`; `test/phase1-domain.spec.ts`                                                                                                                            |
| M2-SYN-03      | Generic extension envelope is bounded to 16 KiB serialized UTF-8, 2,048 nodes and nesting depth 12 before owner-specific schema acceptance                                                  | `src/modules/domain-contracts/domain/contracts.ts`; `test/phase1-domain.spec.ts`                                                                                                                                     |
| M3-SYN-01      | Inert `TEST_ONLY` rules are evaluated deterministically with a stable trace and policy snapshot binding                                                                                     | `src/modules/decisioning/application/decision-pipeline.ts`; `test/decision-pipeline.spec.ts`                                                                                                                         |
| M3-SYN-02      | Scope hierarchy composes conservatively; equal-rank ambiguity is explicit conflict; incomplete/unsupported/stale/unavailable outcomes stay distinct                                         | `test/decision-pipeline.spec.ts`; `test/vertical-slice.spec.ts`                                                                                                                                                      |
| M4-SYN-01      | Caller authorization precedes reference provider read; denied/failing authorization is closed; only the three declared synthetic references are allowed and revisions/references must match | `src/modules/context/application/synthetic-context-access.ts`; `src/modules/context/context.module.ts`; `test/synthetic-context-access.spec.ts`; `test/context-module.spec.ts`; `test/vertical-slice.spec.ts`        |
| M4-SYN-02      | Context result and audit carry only status, caller reference, requested field names and synthetic references; unavailable/stale/incomplete/unsupported are explicit                         | `test/synthetic-context-access.spec.ts`; `test/vertical-slice.spec.ts`                                                                                                                                               |
| M1–M4-SYN-03   | Shadow proposal is isolated from the enforcement registry and remains undispatched                                                                                                          | `src/modules/shadow/domain/shadow-simulation.ts`; `test/appeals-shadow.spec.ts`; `test/vertical-slice.spec.ts`                                                                                                       |

The process-memory decision adapter is explicitly test-only and is not registered in `AppModule`. `DecisioningModule` now uses the Prisma synthetic decision repository; it accepts only synthetic typed inputs and has no decision HTTP route. The default context authorization denies and the default source is unavailable. Database evidence is limited to a separate local validation database. Production decision authority, source adapters, active policy content and execution remain unavailable/gated.

## M5–M7 local implementation trace (2026-12-14)

The counts below cover only safe local implementation requirements for this push. They do not count product approvals, real sources, durable database verification or production acceptance.

| Requirement ID | Behavior                                                                                                                                   | Evidence                                                                                                                                                                       | Status                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| M5-01          | Provider-neutral assessment port returns a strict discriminated result; unsupported, unavailable, failed and timeout outcomes are explicit | `src/modules/decisioning/application/decision-pipeline.ts`; `test/assessment-evidence.spec.ts`                                                                                 | COMPLETE                                                                     |
| M5-02          | Test-only deterministic provider binds provider/rule versions, source/subject/context provenance, uncertainty and completeness             | `src/modules/decisioning/infrastructure/test-only-deterministic-assessment.provider.ts`; `test/assessment-evidence.spec.ts`                                                    | COMPLETE                                                                     |
| M5-03          | Input and collection size are bounded; timeout abort is signaled and sanitized                                                             | `src/modules/decisioning/application/decision-pipeline.ts`; `test/assessment-evidence.spec.ts`                                                                                 | COMPLETE                                                                     |
| M5-04          | Synthetic evaluation suite reproduces present/absent/uncertain/unsupported/unavailable/failed cases                                        | `test/assessment-evidence.spec.ts`; `test/decision-pipeline.spec.ts`                                                                                                           | COMPLETE                                                                     |
| M5-05          | No paid provider, GPU, training, or remote inference dependency; production provider remains unavailable by default                        | `src/modules/decisioning/decisioning.module.ts`; `package.json`                                                                                                                | COMPLETE (local gate)                                                        |
| M6-01          | Evidence observations accept only bounded synthetic reference metadata and reject content payloads                                         | `src/modules/decisioning/domain/evidence-integrity.ts`; `test/assessment-evidence.spec.ts`                                                                                     | COMPLETE                                                                     |
| M6-02          | Missing/incomplete, stale, unavailable and conflicting references produce explicit integrity states and reason codes                       | `test/assessment-evidence.spec.ts`                                                                                                                                             | COMPLETE                                                                     |
| M6-03          | Decision and test-only stored record bind reference keys/integrity status, subject/source revisions, assessment and policy version         | `src/modules/decisioning/domain/contracts.ts`; `src/modules/decisioning/application/decision.repository.ts`; `test/decision-repository.spec.ts`; `test/vertical-slice.spec.ts` | COMPLETE (in-process only)                                                   |
| M6-04          | Invalid evidence integrity blocks assessment/policy evaluation; report allegation, assessment, decision and enforcement remain separate    | `src/modules/decisioning/application/decision-pipeline.ts`; `test/assessment-evidence.spec.ts`; `test/vertical-slice.spec.ts`                                                  | COMPLETE                                                                     |
| M6-05          | Reference-only case association and metadata audit/history exclude body content                                                            | `src/modules/cases/application/case-management.service.ts`; `test/vertical-slice.spec.ts`; `test/case-management.spec.ts`                                                      | COMPLETE (synthetic only)                                                    |
| M7-01          | Strict v1 report handoff is scoped to event/report/community entity reference types; no reported-user/message target or content fields     | `src/modules/cases/domain/community-report-handoff.ts`; `test/phase2-case-domain.spec.ts`; `test/community-report-intake.spec.ts`                                              | COMPLETE                                                                     |
| M7-02          | Authenticated synthetic intake returns accepted/duplicate/rejected/invalid/unavailable outcomes and deterministic case linkage             | `src/modules/cases/application/synthetic-community-report-intake.service.ts`; `test/community-report-intake.spec.ts`; `test/local-synthetic-http.spec.ts`                      | COMPLETE                                                                     |
| M7-03          | Same report reference with different semantic source refs conflicts without overwriting the case                                           | `src/modules/cases/infrastructure/prisma-case.repository.ts`; `test/local-synthetic-http.spec.ts`; `test/vertical-slice.spec.ts`                                               | COMPLETE (source code + in-process; DB not rerun)                            |
| M7-04          | Concurrent local delivery links one synthetic case and preserves auditable replay history                                                  | `test/vertical-slice.spec.ts`; `test/local-synthetic-http.spec.ts`                                                                                                             | COMPLETE (in-process only)                                                   |
| M7-05          | `PENDING` is returned while durable retry work is not due or cannot be claimed                                                            | `src/modules/cases/application/synthetic-community-report-intake.service.ts`; `test/community-report-intake.spec.ts`                                                         | COMPLETE (synthetic unit behavior; DB/runtime unverified) |

Requirement-level local completion: **M5 5/5**, **M6 5/5**, **M7 5/5** for the defined synthetic/local requirements. These counts are supplemental engineering progress, not the weighted M1–M12 score and do not imply database replay or paired Community runtime. `VALIDATED_REFERENCES` describes reference integrity only; it does not establish product or Trust & Safety sufficiency. Test-only in-process adapters do not survive restart.

## M9 synthetic identity-resolution seam (2026-12-15)

The application now has a source-scoped, default-deny identity-resolution interface. It accepts only an opaque source-scoped pseudonym and an opaque authenticated caller reference. Authorization is checked before resolver access. Metadata audit must succeed before resolver access and after a result. The registered application adapters deny authorization, report the resolver unavailable, and provide no audit sink. There is no route, real identity resolver, direct identity lookup, or production authorization policy. The synthetic tests use injected test adapters only and do not establish durable audit or owner approval.

| Requirement ID | Behavior                                                                                                                                | Evidence                                                                                      |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| M9-SYN-01      | Cross-source references and direct identity values are rejected before authorization                                                    | `src/modules/identity/application/identity-resolution.ts`; `test/identity-resolution.spec.ts` |
| M9-SYN-02      | Default authorization denies; the audit interface permits only request/source/purpose metadata, and the default audit sink fails closed | `src/modules/identity/identity.module.ts`; `test/identity-resolution.spec.ts`                 |
| M9-SYN-03      | Resolver access requires successful authorization and a successful prior audit write; audit failure fails closed                        | `src/modules/identity/application/identity-resolution.ts`; `test/identity-resolution.spec.ts` |
| M9-SYN-04      | Cross-source, extra-field, and malformed resolver results are sanitized to `UNAVAILABLE`; results expose only scoped pseudonyms         | `test/identity-resolution.spec.ts`                                                            |
# Internal readiness Phase 2–3 trace

The [Phase 2 acceptance](acceptance/internal-phase-2-core-engine-2026-12-18.md) maps the synthetic decision lifecycle to tests. The [Phase 3 acceptance](acceptance/internal-phase-3-cases-connectors-2026-12-18.md) maps case/evidence access and future connector contracts. Source references omit absent revisions. Production policy, identity and evidence rules remain gated.

Validated synthetic findings are separately persisted as immutable records linked to the assessment and decision. The additive migration does not invent findings for historical assessments. See [Phase 3 acceptance](acceptance/internal-phase-3-cases-connectors-2026-12-18.md) for verification.


## Internal Phase 4–5 trace

The [Phase 4 gate](acceptance/internal-phase-4-local-2026-12-18.md) maps enforcement, appeal, identity and shadow requirements to tests. The [Phase 5 acceptance](acceptance/internal-phase-5-local-2026-12-18.md) records local runtime and migration results. The additive shadow migration preserves existing rollout events without inventing observations.
