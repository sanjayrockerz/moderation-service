# Phase 3 local acceptance

**Status: PASS — synthetic local coordination only.** This is not approval to make production moderation decisions, process real data, connect to another service, or deploy.

## Scope delivered

- Added typed, synthetic-only operation/action/scope/target/decision/policy-version/generation/idempotency contracts. The only domain actions are inert Chat-like and Community-like review markers.
- Added durable operation state, append-only receipts and audit/access-denial records in PostgreSQL. Receipt application is idempotent; exact duplicates are audited as ignored, and late receipts cannot roll state backward. Superseding is restricted to unattempted pending operations and locks both rows in deterministic key order.
- Added explicit lifecycle transitions, scheduled retry and reconciliation primitives. An operation becomes applied only after a matching adapter receipt. Unexpected adapter outcomes remain in progress for reconciliation. Metrics count persisted failed receipts, scheduled retries, all adapter receipts, and reconciliation requests; pending age/count describe the current pending queue.
- Added local scripted test doubles that mutate only in-memory synthetic marker fixtures. They do not call or modify Chat/Community/Messaging/Realtime/Auth/Profile systems.
- Added an internal application service with no HTTP controller. Default authorization denies all callers. Execution defaults disabled, requires development mode and loopback binding if enabled, and cannot be enabled in production.
- Added database checks for synthetic prefixes and matching action/domain/scope, positive generations/attempt counts, immutable operation identity, valid revisions/transitions, receipt-backed terminal state, and append-only receipt/audit history.

No classifier/provider, policy activation, sanction, actual domain enforcement, worker, broker, or integration was added.

## Requirement-to-test matrix

| Requirement | Implemented behavior | Evidence |
|---|---|---|
| P3-COORD-01 | Strict typed operation and receipt inputs; only registered synthetic Chat/Community actions and synthetic references. | `test/enforcement.spec.ts`; `scripts/enforcement-db-smoke.ts` |
| P3-COORD-02 | Operation creation is idempotent under concurrency; key reuse with different operation content conflicts. | `scripts/enforcement-db-smoke.ts` |
| P3-COORD-03 | Status transitions and attempt acquisition serialize; only one concurrent attempt can start. | `test/enforcement.spec.ts`; `scripts/enforcement-db-smoke.ts` |
| P3-COORD-04 | Matching applied receipts are required for APPLIED; partial/failure receipts can be retried only after explicit scheduling; stale generations are rejected. Attempt count advances exactly once per begun attempt. | `scripts/enforcement-db-smoke.ts`; migrations `20261213124558_synthetic_enforcement_coordination`, `20261213130500_enforcement_state_guard_hardening` |
| P3-COORD-05 | Duplicate receipts are idempotent; late/out-of-order receipts are stored as ignored and do not regress status. | `scripts/enforcement-db-smoke.ts` |
| P3-COORD-06 | Lost central receipt can be recovered by adapter reconciliation after a new database connection. | `scripts/enforcement-db-smoke.ts` |
| P3-COORD-07 | Default denial is audited with attempted action; disabled execution does not call an adapter; production cannot enable synthetic execution. | `test/enforcement.spec.ts`, `test/config.spec.ts`, `scripts/enforcement-db-smoke.ts` |
| P3-COORD-08 | Operation identity cannot be rewritten; receipt and audit rows are append-only; synthetic-only and status invariants are DB-enforced. | `scripts/enforcement-db-smoke.ts`; migrations `20261213124558_synthetic_enforcement_coordination`, `20261213130500_enforcement_state_guard_hardening` |
| P3-COORD-09 | Metrics expose pending age/count, scheduled retries, failures, receipts/acknowledgements, and reconciliation counts without asserting an SLO. | `scripts/enforcement-db-smoke.ts` |
| P3-COORD-10 | Schema replays from empty PostgreSQL; synthetic persistence survives client reconnect. | Fresh-database migration and `npm run test:db` below |

## Verification record

Pinned toolchain: Node.js `24.24.0`, npm `12.2.3`, Prisma `7.10.1`, local PostgreSQL `18` (`postgres:18-alpine`). Commands ran in `C:\Users\motis\Downloads\moderation service`; local `.env` contains only disposable placeholders.

| Exact command/action | Result |
|---|---|
| Before edits: `npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run check"` | Passed baseline on Node `24.24.0`/npm `12.2.3`; Phase 0–2 formatting, lint, typecheck, 30/30 tests, build, Prisma validation and three database smokes passed. |
| `npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "npm run format && npm run check"` | Exit 0 after Phase 3 changes. Format check, lint, typecheck, 36/36 tests, build, Prisma validation, and all four database smoke scripts passed. |
| `docker compose exec -T postgres psql -U moderation_bootstrap -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE moderation_phase3_local_20261213 OWNER moderation_app"` | Passed; created a new local disposable logical database. No existing database was deleted or reset. |
| `$env:DATABASE_URL='postgresql://moderation_app:local_only_app_change_me@localhost:54329/moderation_phase3_replay_20261213?schema=public'; npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c ".\node_modules\.bin\prisma.cmd migrate deploy && npm run test:db"` | Passed; replayed all 12 migrations from an empty database, then all four database smoke scripts passed. URL contains only the repository's disposable local placeholder. |
| `$env:DATABASE_URL='postgresql://moderation_app:local_only_app_change_me@localhost:54329/moderation_phase3_replay_20261213?schema=public'; npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "npm run test:db"` | Passed again after final guard and metric assertions; all four database smoke scripts passed against the replayed disposable database. |
| `npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm audit"` | Passed on Node `24.24.0`/npm `12.2.3`; found 0 vulnerabilities. |

One early database smoke attempt timed out while the local container engine was briefly unresponsive. `docker compose ps` then showed PostgreSQL healthy; the retained database smoke and fresh-database migration/replay both passed afterward. The transient failure is not counted as a passing check.

Independent read-only review identified missing authorization-action audit mapping, missing row locks when superseding, missing database invariants, erased Nest interface injection tokens, and gaps in DB smoke assertions, including attempt-count mutation. These were corrected by forward migration and direct-SQL rejection coverage; the final full check and fresh migration replay above ran after the fixes. The reviewer did not modify files.

## Limits and next gate

Execution is a local coordination proof using in-memory inert markers only. No external adapter or queue is registered, and no endpoint exposes this application service. The default runtime authorization provider denies every action. Enabling the synthetic execution flag cannot make production access possible.

Production approval is still required for who may issue and execute domain actions, which decisions/actions are permitted, policy activation, domain-specific receipt/wire contracts, retry ownership/timing, stale/superseded semantics, authorization and audit governance, and each source-owner integration. Anonymous Chat remains read-only for this work; no Chat repository changes were made. If a future authorized integration requires a Chat-side change, it must be separately specified and approved by its owner before implementation.

Phase 3 local acceptance is complete. The next phase, if authorized, is a gated owner-decision and integration-contract review before any real service integration; this work does not begin that phase.
