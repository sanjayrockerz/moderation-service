
## High-impact completion push — 2026-12-15

| Task | Status | Evidence |
| --- | --- | --- |
| Preserve baseline and reconcile available source audit | COMPLETE | Moderation remains on `master`, with no commit/HEAD and existing work untracked. Available M1–M12, phase records, scorecard and MOD-0R references were reviewed. MOD-0 original reports remain unavailable (0/12); Community source observations remain source-level only. Community and Community-group-chat worktrees were inspected read-only; neither was modified. |
| M7 durable local report intake | CODE COMPLETE / DB BLOCKED | Added Prisma inbox/status/event persistence, unique source event/report references, idempotency semantic hash, bounded retry scheduling, lease/attempt fencing, terminal handling and case reconciliation. Source payload, reporter ID and report body are not accepted by the synthetic contract. `scripts/community-inbox-db-smoke.ts` covers replay, concurrent claim, retry exhaustion, reconnect and audit immutability. The script was not run because Docker is unavailable and localhost:54329 refused TCP. No real Community consumer. |
| M10 durable synthetic appeal ledger | CODE COMPLETE / DB BLOCKED | Registered `AppealsModule` in `AppModule`; added repository port, Prisma ledger, CAS revisions, idempotent create, audit-snapshot reconciliation, transition checks and a migration guard. Corrective request remains pending until a synthetic owner receipt. `scripts/appeal-db-smoke.ts` covers lifecycle, reconnect, concurrency and append-only audit, but was not run because PostgreSQL is unavailable. No appeal HTTP API or production reviewer authority. |
| Independent review and reconciliation | COMPLETE | Read-only reviewer confirmed M7 sampled inbox paths and identified M10 authorization-before-lookup and transition/audit alignment gaps. Service now checks synthetic roles before repository reads for assignment, resolution and receipts; repository transition validation now verifies reviewer and outcome metadata. Added a unit test proving wrong-role denial occurs before appeal lookup. |
| Pinned non-database verification | PASS | Node `24.24.0`, npm `12.2.3`: format check, lint, typecheck, full tests (85/85), build, Prisma schema validation, and `npm audit --audit-level=low` (0 vulnerabilities). `Test-NetConnection localhost:54329` failed; `docker ps` could not connect to Docker Desktop Linux engine. Database migration replay and all database smoke scripts were not run. |
| Scorecard | UNCHANGED | M1–M12 remain `505 / 1200 = 42.0833%` (42.08%); no score increase is supported without database verification and broader live/approval evidence. Requirement completion ratios remain supplemental and do not replace the score rubric. |

**Remaining gates:** Run a fresh disposable PostgreSQL migration replay and `npm run test:db` once Docker/PostgreSQL is available. Keep production Community consumption blocked pending source-owner, product, privacy and security approval for a minimized contract. Production reviewer authority, privacy approvals, operational acceptance and production deployment evidence remain absent.

**Next action:** Make the already-configured local Docker/PostgreSQL service available, then run the fresh migration replay and full database smoke suite; this is the shortest evidence path to validate the new M7/M10 persistence code.

## M7/M10 database verification closure — 2026-12-15

### Baseline and isolated setup

- Repository: `master`; no commit/HEAD exists; existing files remain untracked and were preserved. System Node/npm were `v26.8.1`/`11.4.1`; checks below used the pinned Node `24.24.0`/npm `12.2.3` via the repository's `.nvmrc`/package pins.
- Docker Desktop was initially unreachable. The Windows PostgreSQL 17 service was `Running` and accepted TCP on `127.0.0.1:5432`, but both `moderation_app` and `moderation_bootstrap` rejected the repository `.env` credentials on read-only connection to database `postgres`. No existing database was modified.
- Started the documented Compose service under unique project `moderation-verification-20261215-a`, with host port `54330`, container `moderation-verification-20261215-a-postgres-1`, and unique volume `moderation-verification-20261215-a_postgres-data`. The pre-existing `chalant-moderation-dev-postgres-1` container auto-started with Docker Desktop and was left untouched; its `moderation_dev` database was never used.
- Created only `moderation_m7m10_validation_20261215` and `moderation_m7m10_shadow_test_20261215`, each confirmed owned by `moderation_app`. The shadow test database was created but not used by `migrate deploy` or smoke tests.

### Migration and database results

- `npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "npm run prisma:migrate:deploy"` — PASS; fresh validation database applied all **18** migrations.
- `npm exec -- prisma migrate status` — PASS; **18 migrations found, schema up to date, none pending**.
- `npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "npm run test:db"` — PASS; all **7/7** database smoke scripts passed: base, policy, cases, enforcement, decisions, Community inbox, appeals.
- Targeted `npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "tsx scripts/appeal-db-smoke.ts"` — PASS after fixing the initial findings.
- M7 smoke passed concurrent dedupe/claims, report-key conflict, retry/backoff, expired-lease recovery, stale-worker fencing, retry exhaustion, terminal failure, accepted/failure race recovery, case linkage/reconciliation, append-only delivery audit, and Prisma reconnect persistence.
- M10 smoke passed persisted appeal lifecycle, independent reviewer assignment, pending corrective request, stale/concurrent revision rejection, mismatched and out-of-order receipt rejection, matching and duplicate receipt handling, append-only audit, and reconnect persistence. Authorization denial before repository lookup passed in `test/appeals-shadow.spec.ts` as part of the full unit suite.

### Findings and fixes

- Inspection found `scripts/community-inbox-db-smoke.ts` used obsolete method arguments and expected `beginAttempt()` to return `true`; updated it to the current attempt-token API and added stale-worker fencing coverage.
- First full DB-suite attempt exposed a product defect in `PrismaSyntheticAppealRepository.append`: the audit comparison included unrelated Prisma columns, making valid append operations look divergent. The query now selects only sequence/action/actor/outcome, and the targeted plus complete DB suite passed.
- The first targeted appeal rerun then exposed a test assertion using reference equality for a structurally idempotent duplicate receipt; corrected it to deep equality. The rerun passed.
- An initial `npm run prisma:migrate:status` invocation failed because no such package script exists; the supported CLI command `npm exec -- prisma migrate status` was used successfully.

### Pinned full non-database checks

`npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit --audit-level=low"` — PASS: formatting, lint, typecheck, **85/85** unit tests, build, Prisma schema validation, and dependency audit (**0 vulnerabilities**).

### Score update under the unchanged rubric

| M | Dimension | Before | After | Evidence / reason |
|---|---|---:|---:|---|
| M7 | Automated tests | 0.5 | 1.0 | Full synthetic service unit coverage plus fresh PostgreSQL inbox/retry/recovery DB smoke, 18-migration replay, and reconnect checks. |
| M10 | Automated tests | 0.5 | 1.0 | Full appeal unit checks plus fresh PostgreSQL lifecycle/revision/receipt/audit DB smoke, migration replay, and reconnect checks. |
| M7 | Implementation, runtime, approvals, operations, owner acceptance | unchanged | unchanged | No live Community consumer or approved source wire contract; database-backed synthetic runtime does not establish external integration, approval, operations, or source-owner acceptance. |
| M10 | Implementation, runtime, approvals, operations, owner acceptance | unchanged | unchanged | Production reviewer authority and an external owner-authenticated receipt path remain unapproved/unimplemented; local database evidence does not establish them. |

M7 moved from **37.5% to 47.5%**; M10 from **32.5% to 42.5%**. Overall moved from **42.08%** (`505/1200`) to **43.75%** (`525/1200`): each test-dimension increase adds `0.5 × 20% × 100 = 10` score points; `(505 + 10 + 10) / 12 = 43.75%`. M1–M7 scoped mean is now `287.5/700 = 41.07%`. No other M row or rubric weight changed.

### Cleanup and limits

- Confirmed both named validation databases were owned by `moderation_app` and had no active connections, then dropped exactly those two databases. No other database was dropped or altered.
- Stopped only the newly created verification Compose container. Its unique Compose volume remains; pre-existing containers and volumes were left running/untouched. No persistent development or production database was used.
- Verified **database-backed local repository runtime**, including disconnect/reconnect persistence. This is not a full Nest HTTP-to-PostgreSQL composition test, process-crash recovery test, paired Community flow, live integration, staging, or production evidence. The M7 DB smoke drives the inbox repository and synthetic case rows directly; its service contract is separately unit-tested.
- Community source-owner/product/privacy/security approvals, production policy activation, production reviewer authority, live enforcement, and operational/owner acceptance remain blocked or absent.

**Next action:** Before any source integration, obtain source-owner, product, privacy, and security approval for the minimized Community handoff; keep the tested M7/M10 behavior synthetic-only until then.
