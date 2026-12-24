# M7 paired Community handoff closure attempt — 2026-12-16

## Scope and baseline

Attempted the requested local synthetic paired Community handoff closure. No production environment, real data, external repository modification, database, event stream, commit, push, or deployment was used.

- Moderation: `C:\Users\motis\Downloads\moderation service`; branch `master`; no Git HEAD/commit; repository files are untracked in the current baseline. No reset, clean, checkout, or destructive action was performed.
- Community: `C:\Users\motis\Downloads\community`; branch `codex/community-release-closure-20261212`; HEAD `bc70dbc91aff4996438135690c1727c76354951a`; worktree clean; no files changed.
- Toolchain pins: Moderation Node `24.24.0`, npm `12.2.3`; Community Node `22.23.3`, npm `10.9.9`.
- Current score before and after: `515 / 12 = 42.9167%` → **42.92%**. M1–M7: `277.5 / 7 = 39.6429%` → **39.64%**. M7 remains `37.5%` (`0.5 implementation + 0.5 tests + 0.5 runtime + 0 approval + 0 operations + 0.5 owner acceptance`, weighted by the existing rubric). No score dimension moved.
- Moderation contains **19 migration directories**; newest is `20261215130000_community_inbox_source_metadata`. Its database replay remains unverified.

## Source and contract findings

The current Community source event producer was previously inspected at the above recorded commit: `HubReportService` writes the report and outbox event in one Prisma transaction. Its event is `community.report.submitted`, version `1.0`, source `community-service`; event envelope has event ID, event type, version, occurrence time and source; payload includes report ID, Community ID, `reporterId`, reason and priority. The report subject is the Community entity. The inspected event provides no source revision or separate correlation ID; none is fabricated here.

The existing Moderation test projection in `test/vertical-slice.spec.ts` maps event ID, type, version, occurrence time, report ID and Community ID into typed source-scoped synthetic references. It drops reporter identity, reason, priority and unknown payload fields. Its input schema uses passthrough solely to allow projection of an event whose producer currently carries extra fields; the resulting handoff is strict. This remains a synthetic, in-test projection and is **not** connected to the Community publisher, transport or durable Moderation inbox.

Contract approval status: **not approved for real event consumption**. Source-owner, Product, Privacy, Security and Operations approval are still required for exact fields, caller authentication, acknowledgement boundary, delivery/retry/reconciliation behavior, retention and rollback. Real consumer remains absent/disabled.

## Change and test evidence

The existing `SyntheticCommunityReportIntakeService.accept` already returns `PENDING` when a reserved durable retry has a future `nextAttemptAt`; other branches also return it when the attempt cannot be claimed or acknowledgement fencing leaves work unresolved. The old requirement trace incorrectly said the local service never emitted this status. Added one service-level unit test in `test/community-report-intake.spec.ts`: it supplies a future retry time, asserts `PENDING` and verifies case creation is not called. Updated M7-05 trace, integration-contract explanation, scorecard requirement count and progress tracker. No duplicate workflow or identity seam was added.

Pinned check command executed from the Moderation repository:

```powershell
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit"
```

Results: Node `v24.24.0`; npm `12.2.3`; format passed; lint passed; typecheck passed; tests **93 passed, 0 failed** (the new `PENDING` test is among them); Prisma client generation passed during build; TypeScript build passed; Prisma schema validation passed; `npm audit` found **0 vulnerabilities**. These are local checks; no database smoke or migration replay is implied.

## Runtime and database blockers

`docker info --format '{{.ServerVersion}}'` failed because the Docker Desktop Linux-engine named pipe `//./pipe/dockerDesktopLinuxEngine` does not exist. Docker Compose project/container/volume listings fail for the same daemon-unavailable reason. Thus the prior `moderation-step02-20261215a` project, its port `54331`, database `moderation_step02_validation_20261215a`, role and migration history could not be safely inspected or confirmed. No attempt was made to connect to or alter the Windows PostgreSQL service, `moderation_dev`, port `54329`, any unknown database, container or volume. No Compose project, database, role or volume was created by this run.

Blocked/not run:

- Migration replay and pending-migration inspection for all 19 migrations.
- All seven DB smoke scripts (`npm run test:db`); no database-backed test was run.
- Actual Community producer/outbox → Moderation durable inbox/case paired runtime.
- Community Jest/build checks: Community's pinned toolchain is documented, but its local Jest executable is absent; dependency installation and Community worktree changes were not needed for this bounded test-only correction.
- Restart/reconnect, lease expiry/fencing, retry recovery, concurrent durable delivery, crash-before-ack and reconciliation against PostgreSQL.

No migration or database state was reset or changed. The synthetic unit test proves only the application service's due-time branch, not durable retry timing.

## Review and disposition

Focused independent review confirmed the new test exercises the actual intake service branch and supports marking M7-05 complete for the stated synthetic/local behavior. It also confirmed that this evidence does not establish PostgreSQL persistence, migration replay, or paired producer/consumer runtime. Score remains unchanged.

M7 local requirement trace is now **5/5**; that supplemental count does not mean paired integration or database acceptance. M7 weighted score remains **37.5%** and full project score remains **42.92%**. Privacy/security approval, operations and owner acceptance were not inferred from code or tests.

### Exact next action

Restore Docker Desktop access without starting unrelated restart-policy containers. Then inspect the prior isolated project and migration state before deciding whether to reuse it; create a uniquely named disposable database only after confirming its host, port, database name and owner, replay all 19 migrations, run the seven DB smoke scripts, and then run a paired test using the actual Community outbox publisher with the Moderation durable inbox. Keep live event consumption blocked until required owners approve the minimized contract.

## M9 database-smoke safety continuation — 2026-12-16

### Checkout and toolchain evidence

- Inspected checkout: `C:\Users\motis\Downloads\moderation service`.
- Branch: `master`; Git reports **No commits yet** and `HEAD` does not resolve. All repository files appear untracked in this checkout. There is no repository SHA to cite, and no commit was created. Existing files and data were preserved.
- Required toolchain: `.nvmrc` and `.node-version` specify Node `24.24.0`; `package.json` requires Node `24.24.x`, npm `12.2.x`, and `npm@12.2.3`.
- Available toolchain: Node `v26.8.1`, npm `11.4.1`. Node 24 is not available in the current shell. Checks below are explicitly host-toolchain checks, not pinned-toolchain acceptance.
- Docker context is `desktop-linux`. The single bounded `docker info` attempt failed because `npipe:////./pipe/dockerDesktopLinuxEngine` is missing (`The system cannot find the file specified`). No Docker startup retry was made.

### Validation target and data safety

- The previous isolated target is described in the prior record as Compose project `moderation-step02-20261215a`, port `54331`, database `moderation_step02_validation_20261215a`, role `moderation_app`.
- Its current containers, networks, volumes, endpoint reachability, and migration ledger could not be inspected because the Docker daemon is unavailable. Therefore it is **not confirmed safe to reuse**.
- The checked-in Compose defaults describe project `chalant-moderation-dev`, PostgreSQL 18, local port `54329`, and named volume `postgres-data`; live existence/ownership was not confirmed. The local `.env` target is sanitized as `localhost:54329/moderation_dev`, which the smoke guard rejects. No connection was attempted.
- No containers or volumes were created, removed, or modified. No database migration or write was attempted. Windows PostgreSQL 17, production, and shared development databases were not accessed.

### Guard correction and local checks

Source inspection found that the pinned `pg-connection-string` parser accepts URL query parameters that can override connection target fields. The smoke guard previously checked only URL authority fields. Updated `scripts/assert-disposable-database.ts` to reject query parameters `host`, `hostaddr`, `port`, `user`, `password`, `db`, `database`, `service`, and `servicefile`, and to require an explicit port. Added regression cases in `test/db-safety.spec.ts`. This changes only the test-smoke target guard; it does not alter production database configuration or M9 behavior.

Commands and observed results:

- `node --version` → `v26.8.1` (not pinned).
- `npm --version` → `11.4.1` (not pinned).
- `.\node_modules\.bin\tsx.cmd --test test/db-safety.spec.ts` → **PASS**, 2 tests, 0 failures, exit 0.
- `.\node_modules\.bin\prettier.cmd --check scripts/assert-disposable-database.ts test/db-safety.spec.ts` → **PASS**, exit 0.
- `npm run typecheck` → **PASS**, exit 0, using host Node 26 and installed dependencies; pinned Node/npm verification remains unavailable.
- `.\node_modules\.bin\eslint.cmd scripts/assert-disposable-database.ts test/db-safety.spec.ts` → **PASS**, exit 0, using host Node 26.
- Database migration and all DB smoke commands → **NOT RUN**; no confirmed disposable database endpoint was available.

### Seven database smoke scripts reviewed

All seven scripts call the shared disposable-URL guard before constructing a Prisma/PostgreSQL client. All require the local `moderation_app` role and a dedicated `moderation_*_validation`, `_smoke`, or `_test` database. None was executed.

| Script | Database effects and safeguards | Result |
|---|---|---|
| `scripts/db-smoke.ts` | Inserts one foundation probe and deletes that probe in `finally`; disconnects Prisma. | NOT RUN — no verified target |
| `scripts/policy-db-smoke.ts` | Creates deterministic test-only policy/version/audit rows; reruns reuse deterministic records; no cleanup. | NOT RUN — no verified target |
| `scripts/case-db-smoke.ts` | Creates synthetic case and related records; exercises idempotency, lifecycle, constraints, reconnect; no cleanup. | NOT RUN — no verified target |
| `scripts/enforcement-db-smoke.ts` | Writes synthetic enforcement/receipt/audit records through scripted test adapters; no real domain adapter or cleanup. | NOT RUN — no verified target |
| `scripts/decision-db-smoke.ts` | Writes synthetic decisions and append-only audit records; no cleanup. | NOT RUN — no verified target |
| `scripts/community-inbox-db-smoke.ts` | Writes synthetic inbox/case/audit records for lease, retry, race, and exhaustion checks; no cleanup. | NOT RUN — no verified target |
| `scripts/appeal-db-smoke.ts` | Writes synthetic appeal records and audit rows; no cleanup. | NOT RUN — no verified target |

All seven scripts connect through `DATABASE_URL`; none executes DDL or migrations. The shared guard requires a local endpoint, explicit port, `moderation_app` role, and a dedicated validation/smoke/test database name, and rejects production mode. `npm run test:db` chains these scripts and stops on the first failure. No Community credentials, live Community service, external notification, real enforcement, or identity-resolution effect is part of these scripts according to source inspection. The M9 seam remains synthetic and default-deny.

### Migration and M9 status

- Current migration replay, migration ordering/checksum verification, fresh-database replay, repeat-run idempotency, and final schema inspection: **BLOCKED / NOT RUN** because the disposable target and its state cannot be verified without Docker.
- No retained migration ledger or data was changed.
- M9 remains synthetic/default-deny. Local smoke-source review does not prove production caller authentication, cryptographic pseudonym derivation, durable audit, owner approval, or production readiness. Existing M9 score/status is unchanged.

### Exact next action


## Follow-up database verification — 2026-12-16

This section supersedes the earlier Docker-blocked status above for the Moderation migration and smoke lane. The repository still has no Git commit/HEAD, so this execution is identified by the source snapshot and current file hashes rather than a commit SHA.

| Check | Result | Evidence |
|---|---|---|
| Pinned toolchain | PASS | Node `v24.24.0`, npm `12.2.3`; obtained from the existing npm execution cache. No `npm ci` or project dependency reinstall. |
| Docker runtime | PASS | Existing Docker Desktop Linux engine, context `desktop-linux`, server `29.8.0`; no image pull. |
| Existing validation project | INSPECTED / NOT USED FOR WRITES | The prior validation container/volume was identified. Its volume also contains `moderation_dev` and `moderation_shadow`; its validation DB had no `_prisma_migrations` table. It was not a safe isolated write target and was left unchanged. The Windows PostgreSQL 17 service and existing development DB were not used. |
| Fresh migration replay | PASS | Isolated Compose project `moderation-m9v-20261216-360f301d`, dedicated volume `moderation-m9v-20261216-360f301d_pgdata`, fresh DB `moderation_m9_validation_20261216_360f301d`; documented `npm run prisma:migrate:deploy` applied all 19 migrations. A repeat deploy reported no pending migrations. |
| Migration ledger/schema | PASS | 19 ledger rows match migration-directory ordering; completed statuses and stored checksums match raw migration file bytes. PostgreSQL 18.7; 22 public base tables. Nullable provenance fields and expected inbox indexes/constraints present. Application DB owner/role is `moderation_app`; it is not superuser. |
| Retained-data upgrade | PASS | Disposable DB `moderation_m9_validation_20261216_360f301d_upgrade`: first 18 migrations applied, a synthetic legacy inbox row inserted with all provenance null, then migration 19 applied. The row remained `PENDING` with all four provenance fields null; ledger/checksum/order verified after upgrade. Current inbox recovery smoke passed on this upgraded DB. |
| Seven database smoke scripts | PASS, 7/7 | `npm run test:db` completed with exit 0 on separate fresh disposable DB `moderation_m9_validation_20261216_360f301d_smoke`. Scripts: foundation, policy, case, enforcement, decision, Community inbox, and appeal DB smokes. Synthetic records are retained in the disposable DB except the foundation probe, which its script removes in `finally`. No smoke performed DDL or migration. |
| Pinned project checks | PASS | `npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit"` exited 0. Formatting, lint, typecheck, all 96 tests, build/Prisma generation, Prisma schema validation, and audit (0 vulnerabilities) passed. |
| M9 identity boundary | PARTIAL / NO PRODUCTION RESOLUTION | Five synthetic identity-resolution tests pass within the 96-test suite. Default denial, authorization-before-resolution, audit failure handling, source separation, and direct identity input rejection remain as implemented. No real resolver, trusted caller authentication, cryptographic derivation, durable audit, or approval was added or verified. |
| M7 paired Community acceptance | PARTIAL | These are Moderation-side disposable DB and synthetic application checks. No actual Community producer/outbox + transport + durable Moderation consumer pairing was run; minimized contract and source-owner approvals remain outstanding. |

The database verification found and fixed one concrete compatibility defect. Retry-exhaustion reconciliation attempted to construct a full handoff, which requires source provenance, from a persisted references-only inbox row. The code now uses a strict references-only conversion for that reconciliation path; it does not invent source metadata. A focused regression verifies the references-only conversion and rejects unexpected provenance fields. The first failed smoke was diagnostic and stopped before accepting the inconsistent row; the final clean seven-script lane and upgraded-database inbox smoke passed after the fix.

### Scorecard update

Under the existing rubric, M7 automated tests increase from `0.5` to `1.0` for the implemented synthetic/local scope because current migration replay, legacy-row upgrade, ledger/checksum verification, and all seven DB smokes now pass. M7 weighted score changes `37.5% → 47.5%`; M1–M7 mean changes `39.64% → 41.07%`; M1–M12 mean changes `42.92% → 43.75%` (`525/1200`). M7 runtime integration remains `0.5`; approval, operations, and owner acceptance remain `0`. M9 remains `32.5%`; no synthetic seam result is production identity acceptance.

### Environment and data preservation

The new isolated Compose project, container, network, volume and three named disposable databases were created and retained for inspection. No existing containers or volumes were deleted, no old validation/dev DB was written, no production or Windows PostgreSQL target was contacted, and no production data or credentials were used. Starting Docker Desktop caused already-configured restart-policy containers to resume; they were inspected and left in place. No repository commit, push, deployment, or production moderation activation occurred.

### Remaining owner/runtime gates

For M7 paired acceptance, Community source owner, Product, Privacy, Security and Operations must approve the minimized fields, authentication/caller binding, event identity and correlation semantics, retry/acknowledgement ownership, audit boundary, retention, and recovery expectations before a paired synthetic integration may be wired. For M9 production readiness, Privacy, Security, Product and Auth/Profile owners must approve purpose, trusted caller identity, source-keyed cryptographic derivation/key ownership, authorization policy, durable audit, retention, and resolver contract. No production integration is enabled.
