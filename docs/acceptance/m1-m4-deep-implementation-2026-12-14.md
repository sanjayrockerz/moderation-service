# M1–M4 deep implementation acceptance — 2026-12-14

## Result and scope

The M1–M4 synthetic application path is implemented and verified locally. The actual Nest application composition now calls a fail-closed synthetic context boundary, evaluates explicitly `TEST_ONLY` rules, records through an idempotent process-memory repository port, and returns metadata-only history. This is synthetic in-process runtime evidence only. It is not durable decision storage, a live source integration, a production policy evaluation, or production authorization. M5–M12 were not implemented in this task.

## Baseline and preservation

- Repository: `C:\Users\motis\Downloads\moderation service`; branch `master`; `git rev-parse --verify HEAD` reports no commit/HEAD. All repository content was already untracked; preserved.
- Pinned toolchain: Node `24.24.0`, npm `12.2.3` (`.nvmrc`, `.node-version`, `packageManager`). Host had Node `26.8.1` / npm `11.4.1`; checks used the repository pins.
- Current scorecard baseline independently recalculated: **41.25%**, M1 `45%`, M2 `45%`, M3 `45%`, M4 `32.5%`. Historical preceding M1–M4 push reported the same values; the repository confirms them.
- Original twelve MOD-0 reports remain unavailable as stated in existing inventory. Available MOD-0R material remains source-audit evidence, not runtime proof.
- Pre-change pinned baseline command:

```text
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit --audit-level=low"
```

Baseline result: Node `v24.24.0`, npm `12.2.3`; format/lint/typecheck passed; `60/60` tests passed; build and Prisma validation passed; audit found `0` vulnerabilities. No database command was part of that baseline.

## Changes

- `src/modules/context/context.module.ts`, `src/modules/context/application/synthetic-context-access.ts`, `src/modules/decisioning/decisioning.module.ts`: composed the context access use case into the Nest decision path; defaults deny authorization and return unavailable source. No external adapter can be enabled from configuration.
- `src/modules/decisioning/application/synthetic-decision-workflow.service.ts`: validates a versioned request and separately supplied authenticated test principal; enforces source/subject/revision binding; authorizes context before source access; runs assessment/policy; records/query metadata history.
- `src/modules/decisioning/application/decision.repository.ts`, `src/modules/decisioning/infrastructure/test-only-in-memory-decision.repository.ts`: typed separation of decision, assessment summary and audit records. The in-memory adapter is explicitly test-only and is not registered by `AppModule`. Scoped idempotency returns the original evaluation; conflicting replay, decision-ID rebinding and self-supersession reject. Corrections append new decision identity and link history. Subject history is returned as one stable, globally sequenced metadata stream.
- `src/modules/decisioning/domain/contracts.ts`, `src/modules/decisioning/application/decision-pipeline.ts`: explicit supported version and TEST_ONLY fixture contracts; deterministic hierarchy and rule tracing; explicit conflict/no-match/insufficient/unsupported/stale/unavailable/error outcomes. A preview may not combine more than one immutable version of one policy. No activation or production policy content.
- `src/modules/domain-contracts/domain/contracts.ts`, `src/modules/domain-contracts/domain/extension-registry.ts`: extension owner allowlist and owner binding; extension envelope limits of 16 KiB serialized UTF-8, 2,048 JSON nodes and depth 12.
- Tests expanded in `test/context-module.spec.ts`, `test/synthetic-context-access.spec.ts`, `test/decision-pipeline.spec.ts`, `test/decision-repository.spec.ts`, `test/phase1-domain.spec.ts`, `test/vertical-slice.spec.ts`, and `test/appeals-shadow.spec.ts`.
- Documentation updated: `docs/requirements-and-domain-model.md`, `docs/integration-contracts.md`, `docs/implementation-scorecard.md`, `docs/progress.md`.

## Verified synthetic vertical slice

`strict v1 request → local authenticated test principal → context authorization → synthetic reference-only provider → assessment → TEST_ONLY policy preview → scoped idempotent decision/assessment/audit record → caller-scoped metadata history`.

Tests cover successful path, exact replay, changed-input conflict, concurrent delivery, authorization denial before provider access, unavailable/stale/incomplete/unsupported context, policy no-match/conflict/unsupported rule/stale binding/multiple versions, unknown version and extra payload fields, bounded extensions, ID collision prevention, correction history, and no shadow enforcement adapter lookup. Logs are response metadata only; audit/history do not include context payload fields.

This proves the composed in-process Nest path with synthetic test overrides. It does not prove process-restart survival, PostgreSQL, migration replay, live Community/Chat behavior, privacy approval, operational readiness, or an authorized production identity.

## Independent review

Two read-only review passes examined context authorization/minimization, contract compatibility, policy conflict determinism, decision identity/idempotency/history, workflow replay, extension bounds, score math and shadow isolation. Findings were fixed and tests added:

1. Reject decision-ID reuse across distinct idempotency keys and self-supersession.
2. Return the repository-stored evaluation when a concurrent record attempt resolves to replay.
3. Give combined subject audit history stable chronological/tie-broken ordering and a single sequence.
4. Bound generic extension envelope size, node count and depth.
5. Reject multiple versions of the same policy in one TEST_ONLY preview.

The reviewer confirmed these fixes; no material issue remained in the focused M1–M4 review.

## Scores using the unchanged scorecard rubric

Each component below is before → after. Values remain unchanged because this is meaningful synthetic implementation evidence but does not complete broad capability requirements or external/governance gates.

| M | Implementation | Tests | Runtime | Security/privacy approval | Operations | Owner acceptance | Weighted score |
|---|---:|---:|---:|---:|---:|---:|---:|
| M1 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 0.5 → 0.5 | 45% → 45% |
| M2 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 0.5 → 0.5 | 45% → 45% |
| M3 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 45% → 45% |
| M4 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 0 → 0 | 0 → 0 | 32.5% → 32.5% |

Overall project score: **41.25% → 41.25% (0.00 percentage-point change)**. M5–M12 scores are unchanged. For scope context, even setting M1–M4 to 100% while leaving M5–M12 unchanged yields only `727.5 / 12 = 60.625%`; a 75–80% project score cannot be reached by an M1–M4-only task under this rubric. These numbers are evidence coverage signals, not product completeness claims.

Security/privacy tests did not change formal security/privacy approval. The test-only repository did not establish operations or owner acceptance. Synthetic app tests do not increase M1/M4 runtime above the already partial `0.5`, because no domain source integration exists.

## Final verification

Pinned toolchain command, run after all code changes:

```text
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit --audit-level=low"
```

Final results: Node `v24.24.0`; npm `12.2.3`; format passed; lint passed; typecheck passed; full suite **73/73 passed**; Prisma client generation/build passed; Prisma schema validation passed; dependency audit found **0 vulnerabilities**.

Final focused command:

```text
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "tsx --test test/decision-pipeline.spec.ts test/decision-repository.spec.ts test/phase1-domain.spec.ts test/vertical-slice.spec.ts"
```

Result: **27/27 passed** after all review fixes. The full test suite includes all of these tests and passed afterward.

Not run by instruction: Docker/Compose, PostgreSQL, Prisma migrations/replay, database smoke, external repositories/services, staging or production. Prisma client generation and schema validation are not database connectivity evidence. `git diff --check` is not a meaningful full-file check because this repository has no HEAD and all project files are untracked; formatting check covers tracked and untracked project globs instead.

No Docker/PostgreSQL/database work, external repository changes, real Community events, production data/credentials, real enforcement, commits, pushes or deployments occurred.

## Remaining gates and next task

- M1: implement a durable decision/audit repository with transaction/idempotency constraints and restart tests when authorized database checks are available.
- M2: obtain domain-owner-approved extension owners and an explicit multi-version compatibility/deprecation policy before cross-service compatibility runtime.
- M3: obtain product/Trust & Safety policy content, policy authority, activation, rollback and operational approval. Production policy stays disabled.
- M4: obtain named source-owner, product and privacy/security approval for a minimized context contract; only then design a specific real source adapter. No event consumption is authorized.
- Original MOD-0 reports remain absent; no audit content was inferred.

Next highest-value task: proceed with the separately scoped M5–M7 implementation push only when authorized, while retaining the above M1–M4 production gates.
