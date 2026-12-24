# Internal readiness Phase 3 — cases and connector contracts

**Result: COMPLETE for the local synthetic scope.** Phase 2 passed first in the [core engine acceptance](internal-phase-2-core-engine-2026-12-18.md). This result establishes no live connector, production policy, identity authority or deployment readiness.

## Baseline

The repository is on `master` with no HEAD and all project files untracked. Commit-level attribution is unavailable. The interrupted run left nine new files: the shadow module, rollout service, domain and Prisma repository; the synthetic identity audit adapter; the synthetic pseudonym fixture helper and rollout test; the readiness DB smoke; and migration `20261218100000_synthetic_rollout_identity_audit`. It also changed the app module, schema and package scripts. These were preserved and checked, including their synthetic DB smoke. The isolated temporary PostgreSQL cluster started by the interrupted run was verified by its process command and data directory. No other service was started or accessed.

## Requirement trace

| Requirement | Implementation and verification |
| --- | --- |
| Case lifecycle and report association | Existing `CaseManagementService`, durable inbox and Prisma case repository. `scripts/case-db-smoke.ts`, `scripts/community-inbox-db-smoke.ts`, `scripts/local-integrations-db-smoke.ts` cover replay, lifecycle and recovery. |
| Reference-only evidence and access | Separate `READ_EVIDENCE_REFERENCE` authorization; observer case reads omit evidence and its audit entries. Authorized reads append metadata-only `EVIDENCE_REFERENCES_READ`. `scripts/case-connectors-db-smoke.ts` checks denial, redaction, audit and absent revision. |
| Provenance and distinct records | The core decision smoke checks reference integrity and distinct assessment/decision history. Unversioned connector reports do not create a revision-bound decision. Existing synthetic Community decision fixtures use test revisions only; these do not describe source-provided revisions. |
| Seven future tracks | `connector-contract.ts` and `SyntheticConnectorService` reuse existing local intake and receipt paths. `test/synthetic-connectors.spec.ts` and `scripts/case-connectors-db-smoke.ts` check validation, grants, duplicate/conflicting reports, stale receipts and disabled gates. Auth/Profile only checks a configured workload; it performs no lookup. |
| Ownership and gates | [Connector contracts](../integration/internal-connector-contracts.md) list fields, ownership, failure/reconciliation semantics and required approvals. [Open decisions](../open-decisions.md) retains production blockers. |

## Verification

Node 24.24.0, npm 12.2.3, Prisma 7.10.1 and PostgreSQL 18.6. Three uniquely named disposable databases on `127.0.0.1:49696`, role `moderation_app`, were used.

- `moderation_b3b810181ffc4b1096f92ad7ba112fca_validation` upgraded from 24 to 25 migrations.
- `moderation_951c93d24bf0413b987a3bac15e79808_validation` replayed 25 from empty and upgraded to 26. An initial PowerShell interpolation produced an invalid database name and Prisma failed before connecting. Corrected the interpolation and reran.
- `moderation_d6ea26e635e24f778ad02a8d3b35ea54_validation` replayed all 26 from empty. Migration status was up to date. The 25-to-26 upgrade preserved 37 historical assessments and created zero historical findings. New validated findings are separately linked and immutable. All three disposable databases were dropped after owner/session checks. The dedicated temporary cluster was stopped. Its data directory and logs remain for inspection.
- `npm run prisma:generate`, `npm run format:check`, `npm run lint`, `npm run typecheck`, `npm test` (114 passed, 0 failed), `npm run build`, and `npm run prisma:validate` passed.
- `npm run check` passed on the final fresh database, including all 12 `npm run test:db` scripts, notably `core-engine-db-smoke.ts`, `case-connectors-db-smoke.ts` and `synthetic-readiness-db-smoke.ts`. An earlier decision smoke failed on an outdated correction revision expectation; it was corrected and the full suite rerun. An unused import also initially failed lint and was removed.
- `npm audit --audit-level=high` reported 0 vulnerabilities.

The tests run local synthetic adapters and PostgreSQL, including reconnect and application restart checks in the existing connected smoke. They do not run external services or prove paired integration. Retention, deletion, legal holds, real evidence access, identity resolution and production policy remain blocked on owner decisions.

## Scoring

The frozen 24 requirements and weights remain unchanged. The [readiness scorecard](../integration-readiness.md) records dimension changes. The score moves from 81.15% to 87.81%, a 6.67-point increase using unrounded values. The legacy M1–M12 score remains 45.42%. The 90% readiness gate remains open.
