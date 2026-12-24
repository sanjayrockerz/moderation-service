# Internal readiness Phase 2 — core engine

**Result: COMPLETE for the synthetic local scope.** This is separate from the historical case-foundation Phase 2 in the original implementation plan. No production authority or policy approval is implied.

The registered Nest decision workflow evaluates TEST_ONLY fixtures and persists assessments, decisions and audit records in PostgreSQL. Context permission is checked before decision lookup, including replay. A linked correction must retain the source and subject revisions and may supersede only the current decision head. A changed revision or fork is rejected. Revisions are opaque, so the service does not infer their ordering.

| Requirement | Evidence |
| --- | --- |
| Versioned evaluation, scope and conflict | `test/decision-pipeline.spec.ts`, `scripts/core-engine-db-smoke.ts` |
| Provider provenance, uncertainty and failure | Core DB smoke covers timeout, unavailable, failed, unsupported, stale provenance and uncertainty |
| Reference integrity and incomplete context | `test/assessment-evidence.spec.ts`, core DB smoke, connected workflow smoke |
| Idempotency, concurrent replay and immutable corrections | Core DB smoke, `scripts/decision-db-smoke.ts` |
| Authorization before protected lookup | Context permission guard in `synthetic-decision-workflow.service.ts`; core DB smoke and HTTP authentication tests |
| Actual case-linked application and reconnect | `scripts/connected-workflow-db-smoke.ts` |

## Verification

Node 24.24.0, npm 12.2.3, PostgreSQL 18.6. Commands used the pinned cached toolchain. The isolated database was `moderation_b3b810181ffc4b1096f92ad7ba112fca_validation` on loopback port 49696, role `moderation_app`, in the interrupted run's dedicated temporary cluster. Its process command and data directory were verified before use. No shared database was used.

- `npm run prisma:generate`, `npm run prisma:migrate:deploy`, `npm exec -- prisma migrate status` passed. All 24 migrations applied; schema up to date.
- `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test` (111 passed, 0 failed), `npm run build`, `npm run prisma:validate` passed.
- `npm run test:db` passed all 11 smoke scripts. The first run failed in the decision smoke because its expected revision still referred to the old fixture. Corrected the expectation and reran the full suite successfully.
- `npm audit --audit-level=high` reported 0 vulnerabilities.

The DB suite includes the preserved interrupted run's synthetic rollout/identity smoke. It does not prove production identity resolution, live integrations, policy approval or enforcement. Phase 3 may begin only after this gate.

Final Phase 3 verification additionally covers separately persisted immutable validated findings through the additive 26th migration. See [Phase 3 acceptance](internal-phase-3-cases-connectors-2026-12-18.md) for final results and cleanup.
