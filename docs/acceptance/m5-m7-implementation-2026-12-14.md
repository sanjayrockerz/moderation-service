# M5–M7 implementation acceptance — 2026-12-14

## Outcome

Implemented and verified safe local synthetic work for M5 assessment, M6 evidence-reference integrity, and M7 report-reference intake/case linkage. This does not complete the broad approved M5–M7 capabilities or authorize production use. Requirement counts are **M5 5/5, M6 5/5, M7 4/5**; the uncompleted M7 item is an emitted asynchronous `PENDING` outcome, which the synchronous local intake does not produce.

## Baseline and preservation

- Repository: `C:\Users\motis\Downloads\moderation service`.
- Branch: `master`; no HEAD or commit exists. All project files were already untracked and remain preserved.
- Pinned toolchain: Node `24.24.0`, npm `12.2.3`. Host Node/npm differ; every check used repository pins.
- Baseline scorecard independently confirms total **41.25%**; M5 `32.5%`, M6 `40%`, M7 `37.5%`.
- Pre-change non-database baseline command:

```text
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit --audit-level=low"
```

Result: Node `v24.24.0`, npm `12.2.3`; format/lint/typecheck passed; full suite **73/73 passed**; build/Prisma validation passed; audit found `0 vulnerabilities`. No DB command was run in the baseline.

## Changes

### M5 — assessment

- Added `TestOnlyDeterministicAssessmentProvider`, not registered in the production `AppModule`. It is used only through the synthetic test composition.
- Assessment results now bind provider version, rule version, subject/source revision and context references, completeness and uncertainty. Unsupported, unavailable, failed and timed-out results have explicit statuses.
- The decision pipeline bounds serialized request size, signals an `AbortSignal` on timeout, sanitizes provider failures, and stops policy evaluation on failed/unsupported/incomplete assessment outcomes.
- Added a reproducible six-case fixture suite for present, absent, uncertain, unsupported, unavailable and failed inputs. These are implementation fixtures, not a moderation quality dataset; no accuracy threshold or real-world performance claim is made.

### M6 — evidence integrity

- Added reference-only synthetic evidence observations and integrity outcomes for no/missing references, incomplete, stale, unavailable, conflicting and validated references.
- Reference keys and integrity status/reasons are bound into the decision and test-only stored decision record. Invalid evidence integrity stops assessment/policy evaluation.
- The case receives only a source reference; no content, attachment, identity, retrieval client, retention period or legal hold was added.
- `VALIDATED_REFERENCES` means the provided synthetic references are structurally complete and revision-matched. It is **not** a product or Trust & Safety sufficiency rule.

### M7 — local report intake

- Added strict typed prefix checks for synthetic event, Community report and Community entity references. No reported-user/message target is accepted.
- Added an authenticated local intake service with typed `ACCEPTED`, `DUPLICATE`, `REJECTED`, `INVALID` and retryable `UNAVAILABLE` outcomes. The result schema also recognizes `PENDING`, but this synchronous path does not emit it.
- Same report identity replays to the same synthetic case; changed source references conflict without overwriting it. The route returns case key/revision metadata, not report payloads.
- The actual Nest test composition exercises case linkage, evidence-reference association, assessment, reference integrity, decision, audit/history and concurrent duplicate delivery using in-memory adapters.

Files changed include:

- `src/modules/decisioning/domain/contracts.ts`
- `src/modules/decisioning/application/decision-pipeline.ts`
- `src/modules/decisioning/infrastructure/test-only-deterministic-assessment.provider.ts` (new)
- `src/modules/decisioning/domain/evidence-integrity.ts` (new)
- `src/modules/decisioning/application/decision.repository.ts`
- `src/modules/decisioning/infrastructure/test-only-in-memory-decision.repository.ts`
- `src/modules/decisioning/application/synthetic-decision-workflow.service.ts`
- `src/modules/cases/application/synthetic-community-report-intake.service.ts` (new)
- `src/modules/cases/domain/community-report-handoff.ts`
- `src/modules/cases/http/local-synthetic-case.controller.ts`
- `src/modules/cases/cases.module.ts`
- `test/assessment-evidence.spec.ts` (new)
- `test/community-report-intake.spec.ts` (new)
- `test/decision-pipeline.spec.ts`, `test/decision-repository.spec.ts`, `test/appeals-shadow.spec.ts`, `test/local-synthetic-http.spec.ts`, `test/vertical-slice.spec.ts`
- `package.json`
- `docs/requirements-and-domain-model.md`, `docs/integration-contracts.md`, `docs/integration/community-synthetic-handoff.md`, `docs/implementation-scorecard.md`, `docs/progress.md`

No Prisma schema or migration was changed.

## Requirement completion counts

The stable requirement IDs and source/test mapping are in [requirements and domain model](../requirements-and-domain-model.md).

| Decision | Completed / total | Limitation |
|---|---:|---|
| M5 | 5 / 5 | Local deterministic test provider only; no approved production provider, quality target or representative evaluation data. |
| M6 | 5 / 5 | Technical reference integrity only; real evidence access and product sufficiency rules remain unapproved. |
| M7 | 4 / 5 | `PENDING` is modeled/tested as a distinct contract state but not emitted by a synchronous implementation. |

These supplemental local counts do not change the score rubric.

## Weighted scores (unchanged rubric)

All cells show before → after. No dimension changes because the new code completes local synthetic behavior but not the full M capability or its governance/runtime gates.

| M | Implementation | Tests | Runtime | Security/privacy approval | Operations | Owner acceptance | Weighted score |
|---|---:|---:|---:|---:|---:|---:|---:|
| M5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 0 → 0 | 0 → 0 | 32.5% → 32.5% |
| M6 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 0 → 0 | 40% → 40% |
| M7 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 0 → 0 | 0.5 → 0.5 | 37.5% → 37.5% |

Overall project score, recalculated from the current M1–M12 rows: **495 / 12 = 41.25% → 41.25%**. M1–M4 and M8–M12 scores did not change. Security/privacy tests are not formal approvals, and local in-process tests do not count as live Community integration or durable operations.

## Verification

Final pinned-toolchain command:

```text
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit --audit-level=low"
```

Final result: Node `v24.24.0`, npm `12.2.3`; formatting, lint, typecheck passed; full test suite **81/81 passed**; build passed; Prisma validation passed; audit found **0 vulnerabilities**.

Focused command:

```text
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "tsx --test test/assessment-evidence.spec.ts test/community-report-intake.spec.ts test/decision-pipeline.spec.ts test/decision-repository.spec.ts test/local-synthetic-http.spec.ts test/vertical-slice.spec.ts"
```

Result: **33/33 passed**. Initial development attempts caught and fixed contract fixture omissions, source-prefix fixture mismatches, an unauthenticated test body missing its JSON content type, and a TypeScript optional-principal error; final focused and full runs passed afterward.

The build's Prisma client generation and schema validation did not connect to a database. Not run: Docker/Compose, PostgreSQL connectivity, migrations/replay, database smoke, external services/repositories, staging or production. No dependency changed, no production provider or real policy content was added, and no source integration was exercised.

## Review and remaining gates

Focused review checked provider result semantics, uncertainty/provenance binding, bounded input and timeout handling, evidence minimization, case/replay conflict behavior, authorization, audit/log payloads, and that policy activation/enforcement remain disconnected. The final tests cover those local boundaries.

Remaining gates: source-owner/product/privacy/security approval of any Community contract; trusted production identity and access policy; policy/assessment quality targets; product-level evidence sufficiency rules; durable storage/restart and database verification; async intake semantics if `PENDING` is needed. The existing handoff notes MOD-0R is source-audited only and the twelve original MOD-0 reports are absent; their contents were not inferred.

No Docker/PostgreSQL/database infrastructure, Community/Chat/Messaging/Realtime/Profile/Auth repository, real data, real event, production policy activation, real enforcement, commit, push or deployment was touched.
