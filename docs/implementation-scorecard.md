# M1–M12 implementation scorecard

## 2026-12-19 Standalone Moderation Service Handoff Readiness Score (Separate)

The [end-to-end handoff readiness audit](audits/end-to-end-handoff-readiness-audit-2026-12-19.md) introduces a separate **Standalone Moderation Service Handoff Readiness Score** (**87.50%**, verdict `CONDITIONALLY_READY`) using six weighted standalone categories (Core completeness 20%, Architecture/contracts 20%, Database/persistence 20%, Local runtime/verification 20%, Security/privacy 10%, Handoff docs/reproducibility 10%). It does not penalize deliberately deferred external integrations and does **not** alter or replace the legacy M1–M12 capability score (`545/12 = 45.42%`) or the 24-requirement internal integration-readiness rubric (`88.65%`).

## 2026-12-18 synthetic handoff reconciliation

Caller-bound inbox replay and separate case/decision status are locally verified. A fresh 23-migration replay and 9 database smoke scripts passed. See [acceptance](acceptance/local-handoff-reconciliation-2026-12-18.md). Source-owned outboxes and full paired runtime remain open. Official scores remain 545/12 = 45.42% overall and 307.5/7 = 43.93% for M1–M7.


## 2026-12-17 Priority 5 local integration

The [local acceptance](acceptance/priority-5-local-2026-12-17.md) records 22 migrations, 107 passing tests and nine passing database smoke scripts. The actual normal Chat report methods ran against a SQL fixture and the Moderation receiver. Auth signing and Realtime acknowledgement serialization used pinned source. Anonymous Chat and Messaging use synthetic receiver fixtures. Source outboxes, full paired services and production approvals remain open.

The official rubric is unchanged. Overall remains 545 / 12 = 45.42% and M1–M7 remains 307.5 / 7 = 43.93%. Source-method and receiver tests provide partial local evidence. They do not establish complete source integrations or approval gates.


## 2026-12-16 local Community handoff and policy administration

M3 automated tests rise from 0.5 to 1.0 under the existing rubric. Local
PostgreSQL checks exercised authorized version creation, concurrent switching,
rollback by new immutable version, precedence conflict, and the disabled
activation gate. The TEST_ONLY evaluator consumed active database fixtures.
M3 is 55%. M7 remains 47.5% because the paired test substituted a local HTTP
transport for Kafka and did not verify live consumption. No new approval or
operations credit was awarded.

Overall rises from 535/12 = 44.58% to 545/12 = 45.42%. M1–M7 rises from
297.5/7 = 42.5% to 307.5/7 = 43.93%. Earlier dated narratives below are
historical. See the [local acceptance record](acceptance/community-policy-local-2026-12-16.md).

## 2026-12-16 connected workflow and service authentication

The published weights remain unchanged. A guarded
synthetic Nest route now composes intake, reference-only context, TEST_ONLY
evaluation and the decision repository. Signed service credentials are checked
against server-owned operation/source grants and access is audited. New decision
records can link to a locked case revision. Local in-process tests and schema
validation provide engineering evidence. A fresh PostgreSQL 18.6 cluster
replayed all 20 migrations and passed eight database smoke scripts, including
the connected workflow, stale-case rejection, append-only access audit and
application restart replay.
No production authority, source integration or owner approval was established.
See [workflow acceptance](acceptance/connected-workflow-auth-2026-12-16.md).

M1 automated tests rise from 0.5 to 1.0 for the implemented local decision
authority path, including database-backed replay, revision fencing and audit.
M1 rises from 45% to 55%. M4 remains 32.5% and M9 remains 32.5%.
Tests do not constitute formal security/privacy approval. The overall rises
from 525 / 12 = 43.75% to 535 / 12 = 44.58%, and M1–M7 rises from
287.5 / 7 = 41.07% to 297.5 / 7 = 42.5%.

This scorecard separates code from verification and governance. M1–M12 are approved architecture decisions; this measurement rubric is a proposed tracking method, not an additional architecture approval. Scores incorporate evidence through 2026-12-15; phase acceptance records remain historical and are not represented as checks rerun in this session.

## Rubric

Each dimension is scored `0` (no demonstrated evidence), `0.5` (partial evidence), or `1` (complete evidence for the stated M capability). Source audit alone scores zero for runtime. Synthetic local tests do not count as live integration, production approval, or production operation. An unrun check scores zero. Overall M score = implementation × 25% + automated tests × 20% + runtime integration × 20% + security/privacy approvals × 15% + operations × 10% + owner acceptance × 10%. The project score is the unweighted average of M1–M12 scores. A capability is green only when each required dimension is fully evidenced; a high aggregate cannot override a blocked gate.

The requested substantial-completion target is at least 90% verified coverage for each applicable capability, measured against its approved requirement set, with no unresolved required gates. The scores below are coarse evidence coverage signals, not a substitute for the requirement-level trace or a completion claim.

## Evidence by decision, 2026-12-16

| Decision                                                                | Implementation | Tests | Runtime integration | Security/privacy approval | Operations | Owner acceptance | Weighted score | Main evidence / gap                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------- | -------------: | ----: | ------------------: | ------------------------: | ---------: | ---------------: | -------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1 central moderation authority; domains retain canonical state/actions | 0.5 | 1 | 0.5 | 0.5 | 0 | 0.5 | 55% | Signed local service identity, durable case-linked decisions, stale-case fencing, immutable audit and application restart replay verified on disposable PostgreSQL. Production authority and domain handoff remain blocked. |
| M2 bounded typed extensibility                                          |            0.5 |   0.5 |                 0.5 |                       0.5 |          0 |              0.5 |            45% | Strict app contracts, one declared version, owner/version extension allowlist and bounded payload envelope; no production extension governance.                                                                                                                |
| M3 composable versioned policies and safe activation/rollback | 0.5 | 1 | 0.5 | 0.5 | 0.5 | 0 | 55% | Local TEST_ONLY administration, immutable switch/rollback and conflict evaluation verified on disposable PostgreSQL. Production activation remains blocked. |
| M4 federated purpose-bound minimal context                              |            0.5 |   0.5 |                 0.5 |                         0 |          0 |                0 |          32.5% | Nest-composed synthetic ref-only context access; default deny/unavailable; no source/privacy approval or live source integration.                                                                                                                              |
| M5 cost-efficient hybrid assessment                                     |            0.5 |   0.5 |                 0.5 |                         0 |          0 |                0 |          32.5% | Deterministic test provider now reports version/provenance/uncertainty and bounded timeout outcomes; no production provider or quality thresholds.                                                                                                             |
| M6 evidence-governed distinct findings and decisions                    |            0.5 |   0.5 |                 0.5 |                       0.5 |          0 |                0 |            40% | Reference integrity binds into synthetic decisions; no product sufficiency rule, real retrieval or privacy approval.                                                                                                                                           |
| M7 federated report intake and durable central cases | 0.5 | 1 | 0.5 | 0 | 0 | 0.5 | 47.5% | Actual Community writer and relay paired with durable Moderation using a test HTTP transport. Kafka delivery, production approvals and operations remain unverified. |
| M8 durable idempotent enforcement coordination                          |            0.5 |   0.5 |                 0.5 |                       0.5 |        0.5 |              0.5 |            50% | Fresh local PostgreSQL smoke exercised synthetic operation lifecycle, receipts, retry/reconcile and reconnect; no real domain adapter/runtime receipt.                                                                                                         |
| M9 scoped pseudonymous identity and controlled resolution               |            0.5 |   0.5 |                 0.5 |                         0 |          0 |                0 |          32.5% | New default-deny source-scoped pseudonym seam has synthetic authorization/audit-order tests; no durable audit adapter, real resolver, authorization policy, or production identity resolution.                                                                 |
| M10 independent appeals and owner corrective-action acknowledgement     |            0.5 |     1 |                 0.5 |                         0 |          0 |                0 |          42.5% | Fresh disposable PostgreSQL replay and appeal DB smoke passed for lifecycle, stale/concurrent revisions, append-only audit, pending correction, and mismatched/out-of-order/duplicate receipts. No production reviewer authority.                              |
| M11 modular NestJS/PostgreSQL/Prisma service                            |              1 |     1 |                 0.5 |                       0.5 |        0.5 |              0.5 |          72.5% | Fresh local migration replay, DB smokes and compiled Nest startup/readiness on loopback; no deployment/staging evidence.                                                                                                                                       |
| M12 incremental shadow rollout, authority transfer and rollback         |            0.5 |   0.5 |                 0.5 |                       0.5 |          0 |                0 |            40% | Synthetic non-dispatch simulation locally verified; no shadow parity, authority transfer, rollback or ops rehearsal.                                                                                                                                           |

**Prior project score before the connected-workflow update: 43.75%** by the unchanged published weighted method (`525 / 12`). M7 automated tests rise from `0.5` to `1.0` because the current nullable-provenance migration, preserved legacy-row upgrade, migration ledger/checksums, and all seven DB smoke scripts now pass on a dedicated disposable database; this adds 10 weighted project points. M7 is `47.5%`; M10 remains `42.5%`; other M rows are unchanged. M1–M7 scoped mean is `287.5 / 7 = 41.07%`. M7 runtime integration remains `0.5`: no actual Community publisher + durable inbox paired runtime, and no source-owner approval or operational acceptance. No production reviewer authority, privacy/security approval, or owner acceptance is implied. **No M capability is substantially complete at the 90–95% target.**

The M10 evidence above is from the earlier recorded database-closure run. The 2026-12-16 follow-up supersedes the 2026-12-15 Docker-blocked note for the source-metadata migration: it was replayed on fresh disposable PostgreSQL 18, upgraded over 18 earlier migrations with a synthetic all-null provenance inbox row preserved, and checked against the complete migration ledger. The older record remains historical, not current status.

M1–M4 deep implementation work on 2026-12-14 extended the Nest-composed synthetic path, strict extension ownership/version checks, deterministic TEST_ONLY evaluator, and a test-only idempotent decision/audit repository boundary. This run adds durable synthetic-only Prisma decision, assessment and audit records, but M1 remains partial without production identity authority or domain handoff. The current run's exact evidence is in [MOD-0 through M7 implementation validation](acceptance/mod0-m7-implementation-validation-2026-12-14.md).

The M5–M7 push (2026-12-14) adds a test-only deterministic assessment provider and versioned metadata, technical evidence-reference integrity, and typed local report-intake outcomes. These improve synthetic requirement coverage but do not complete M5–M7 under the unchanged broad capability rubric. The earlier acceptance's “no score change” and M8-only runtime update were accurate for that earlier session; the current M7 test-score update is recorded above.

## Supplemental requirement completion (M1–M7)

This count is separate from weighted capability scoring. A requirement is complete only for its stated synthetic/local behavior, not production readiness.

| Decision | Completed / total | Remaining local requirement                                                                                                                                        |
| -------- | ----------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| M1       |             4 / 4 | Synthetic durable ledger only; no production identity authority, decision API or domain handoff.                                                                   |
| M2       |             3 / 3 | One supported contract version; no cross-service compatibility runtime.                                                                                            |
| M3       | 2 / 2 | Local TEST_ONLY administration and evaluation verified. Production activation remains blocked. |
| M4       |             2 / 2 | Synthetic context only; no source adapter or privacy approval.                                                                                                     |
| M5       |             5 / 5 | Production quality dataset, approved thresholds and provider selection remain outside this synthetic push.                                                         |
| M6       |             5 / 5 | `VALIDATED_REFERENCES` confirms technical reference integrity only; no product evidence sufficiency rule is approved.                                              |
| M7       | 5 / 5 | Local synthetic writer/relay and durable inbox paired via test HTTP transport. Live consumption remains blocked. |

M1–M7 scoped score is now `287.5 / 7 = 41.07%`. Overall M1–M12 weighted total is **43.75%** (`525/12`). Requirement counts above do not change the rubric or its score. The current M8–M12 rows total `237.5/500`; with those rows unchanged, a perfect M1–M7 subtotal would produce `(700 + 237.5)/12 = 78.125%` (78.13%). Reaching 80% requires complete M1–M7 evidence and at least `22.5` additional weighted points across M8–M12. No comparable approved requirement denominator exists for M8–M12, so this tracker does not invent one.

**Arithmetic and evidence update (2026-12-16):** M8–M12 sum to `237.5`. M1–M7 now sum to `287.5`, for `525` total and `43.75%`. M7's automated-test dimension is `1.0` for the implemented synthetic/local scope after fresh/upgrade migration and seven-script DB verification; its separate runtime-integration dimension remains `0.5` until the actual Community publisher and durable Moderation inbox are paired. Weights and rubric are unchanged. See [M7 paired handoff closure attempt](acceptance/m7-paired-community-handoff-2026-12-16.md).

## Traceability

The source-to-requirements-to-tests maps are in `docs/requirements-and-domain-model.md`, phase acceptance records, and `docs/integration/community-synthetic-handoff.md`. Phase 0–3 records document local accepted scope. MOD-0R observations remain source-audited only; the original twelve MOD-0 reports remain unavailable as recorded in the handoff inventory. Evidence for the preceding M1–M12 push is in `docs/acceptance/implementation-push-2026-12-14.md`; the M1–M4 focused push is in `docs/acceptance/m1-m4-implementation-push-2026-12-14.md`. M1–M4 scores remain unchanged after the focused push because persistence, full compatibility, activation/rollback, source composition and governance evidence are incomplete.

## Separate internal integration-readiness view

The [fixed internal rubric and evidence map](integration-readiness.md) reports 81.15% based on source inspection and historical local acceptance. This is a separate measure, below the 90% gate. The historical M1–M12 score above remains 45.42% and its rubric is unchanged. No application or database verification was run for this documentation task.
# Separate internal readiness score

The historical M1–M12 rubric and scores remain unchanged. The separate [internal readiness scorecard](integration-readiness.md) records the locally verified Phase 2–3 result and its fixed denominator.
