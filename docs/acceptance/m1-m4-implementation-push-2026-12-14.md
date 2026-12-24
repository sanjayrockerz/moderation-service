# M1–M4 implementation push acceptance evidence — 2026-12-14

## Result

M1–M4 local foundations were strengthened with explicit record types/provenance, explicit assessment contract version, TEST_ONLY policy preview fixtures, and a reference-only fail-closed context access seam. No score dimension changed under the existing rubric: current project score remains **41.25%**. The implementation is more explicit and safer, but evidence remains partial for each capability. M5–M12 were not implemented or rescored.

## Baseline and preservation

- Repository: `C:\Users\motis\Downloads\moderation service`, branch `master`, no HEAD/commit; existing untracked work preserved.
- Pinned toolchain used for checks: Node `24.24.0`, npm `12.2.3`.
- Read the scorecard, AGENTS instructions, current M1–M4 source/tests, requirements, integration contracts, architecture/open decisions, progress, the previous implementation-push acceptance, available MOD-0R handoff/reports, and Phase 0–4 records. Original twelve MOD-0 reports remain absent; no contents inferred.
- No external repositories or services were accessed. No database or infrastructure checks were run.

## Changes

- `src/modules/domain-contracts/domain/contracts.ts`: added explicit supported contract version schema (`1.0` only) and required it on normalized assessment contracts.
- `src/modules/decisioning/domain/contracts.ts`, `src/modules/decisioning/application/decision-pipeline.ts`: TEST_ONLY policy preview fixtures replace lifecycle `ACTIVE`; preview maps the test marker into planner candidate status only in-memory. Decision, assessment and finding records have distinct discriminators; decision response now binds provenance to request, subject/source revisions, assessment and policy version. Provider response remains strict and content-free.
- `src/modules/context/application/synthetic-context-access.ts`: added a local synthetic-only context request seam with a fixed reference field allowlist, explicit purpose, authorization-before-source-access, strict request/response validation, stale/incomplete/unavailable/unsupported/denied outcomes, revision/entity binding, sanitized results and metadata-only audit fields. It is not in the Nest runtime composition and has no production source adapter.
- `test/synthetic-context-access.spec.ts`, `test/phase1-domain.spec.ts`, `test/decision-pipeline.spec.ts`, `test/vertical-slice.spec.ts`, `test/appeals-shadow.spec.ts`, `package.json`: tests cover contract version rejection, TEST_ONLY fixture guard, stale policy/revision, explicit finding/decision provenance, context denial/failure, overbroad/duplicate/unknown fields, revision/reference binding, redaction, and full regression coverage.
- `docs/requirements-and-domain-model.md`, `docs/integration-contracts.md`, `docs/progress.md`, `docs/implementation-scorecard.md`: documented current compatibility and evidence limits.

## M1–M4 score evidence (before → after)

Scores are the exact per-M values in `docs/implementation-scorecard.md`; no values changed in this push.

| M | Implementation | Tests | Runtime | Security/privacy approval | Operations | Owner acceptance | Score | Why unchanged |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| M1 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 0.5 → 0.5 | 45% → 45% | Decision contract is clearer and existing local vertical slice remains verified; no durable authoritative decision/audit store, production authority or operations evidence. |
| M2 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 0.5 → 0.5 | 45% → 45% | Explicit current version and extension validation are tested; no older supported contract version, production extension owner registrations, or cross-service compatibility runtime. |
| M3 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 45% → 45% | TEST_ONLY fixtures and deterministic preview are safer; no product policy content, authorized activation/rollback or operational rehearsal. |
| M4 | 0.5 → 0.5 | 0.5 → 0.5 | 0.5 → 0.5 | 0 → 0 | 0 → 0 | 0 → 0 | 32.5% → 32.5% | New unit-tested reference-only seam is not composed into the Nest app or a real source; privacy/source-owner approval and durable access audit remain absent. |

Per M score calculations are unchanged: M1 `45%`, M2 `45%`, M3 `45%`, M4 `32.5%`. Overall remains `495 / 12 = 41.25%` using the unchanged weighted rubric. The theoretical ceiling from changing only M1–M4 to 100% while leaving M5–M12 untouched would be `727.5 / 12 = 60.625%`; a 75–80% total is mathematically impossible under this M1–M4-only scope. This ceiling is illustrative, not a forecast or score award.

## Independent review

Read-only independent review identified that source-returned context identifiers were not compared with requested identifiers, and requested a negative case for production-looking ACTIVE fixtures. Both were fixed. Re-review confirmed reference/revision binding and strict TEST_ONLY fixture rejection; no additional material issue was reported. Reviewer also confirmed that decision/audit persistence and context runtime composition are still absent and must remain score gates.

## Verification

Pinned command group for static checks and tests (all components through `npm test` completed successfully):

```text
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "npm run format:check && npm run lint && npm run typecheck && npm test"
```

Results: format check passed; lint passed; typecheck passed; **60/60 tests passed**.

Build/Prisma/audit commands:

```text
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "npm run prisma:generate"
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "npm run build && npm run prisma:validate && npm audit --audit-level=low"
```

Results: Prisma Client generation succeeded; build succeeded; Prisma validation succeeded; npm audit found **0 vulnerabilities**.

The first full suite attempt found one stale shadow-test fixture after adding the decision discriminator/provenance. The fixture was updated and the full test suite rerun successfully. A combined command session was interrupted after the tests while Prisma generation was starting; a subsequent separate build exposed incomplete generated Prisma types. Standalone `npm run prisma:generate` completed, and the subsequent build/validation/audit group succeeded. No schema or migration was changed.

Focused tests:

```text
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c ".\\node_modules\\.bin\\tsx.cmd --test test/phase1-domain.spec.ts test/decision-pipeline.spec.ts test/synthetic-context-access.spec.ts test/vertical-slice.spec.ts"
```

Result: **21/21 passed** before the final full regression; the full suite then passed 60/60.

Not run: Docker/Compose, PostgreSQL connectivity, migrations/replay, database-backed tests, external integration, staging or production checks. `git diff --check` emitted no errors; because all repository files are untracked, Git cannot evaluate them as a tracked diff.

## Remaining boundaries

- M1 decision persistence, request idempotency ledger, immutable durable audit and trusted authority remain unimplemented.
- M2 supports only current `1.0`; backward/forward compatibility behavior and production source-domain extension ownership require version contracts and approvals.
- M3 evaluator is a synthetic preview, not policy content evaluation or activation; rollback/operations gates remain off.
- M4 access seam is unit-tested but not in the Nest application composition; no real source retrieval, context data, PII, or source-owner/privacy approval exists.
- Scope does not authorize M5–M7 work. Community event consumption remains blocked.

No Docker/PostgreSQL/database work, external repository changes, real Community events, real data, real enforcement, commit, push, or deployment occurred.
