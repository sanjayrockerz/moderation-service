# Phase 1 acceptance record

**Status:** implementation and local checks complete; activation and external administration remain gated. **Date:** 2026-12-13 (Asia/Kolkata).

## Scope completed

- Added strict typed subject, source, context, normalized assessment/finding and opt-in domain extension contracts. No assessment provider or domain extension validator is registered by default.
- Added policy identity, opaque schema-versioned document, immutable version snapshot, scope, lifecycle, deterministic precedence ordering and explicit equal-rank conflict reporting. Policy documents are stored, never evaluated in Phase 1.
- Added PostgreSQL persistence for policy definitions, versions, lifecycle state and audit events. Database triggers reject update/delete of definitions, snapshots and audit rows; lifecycle state has immutable identity, monotonic revision, allowed-transition checks and no-delete behavior. A partial unique index permits at most one active version per policy.
- Policy activation defaults to disabled. There are no policy HTTP routes because no trusted identity provider exists. The application service uses a deny-all authorization adapter for both read and write operations until one is configured.
- Local migrations and application access currently share the Phase 0 non-superuser database role, which owns only the dedicated service databases. It has no cluster-level role creation or database creation rights, but it can alter objects within those databases. Separate migration-owner and runtime-DML credentials are a prerequisite before exposing authenticated administration or production use.
- Added unit tests and a real PostgreSQL smoke that uses only synthetic test data. It verifies persistence and database-enforced immutability.

## Toolchain observed

- Node.js: `24.24.0` (repository `.node-version` and `.nvmrc`).
- npm: `12.2.3` (`packageManager` pin).
- PostgreSQL container: `postgres:18-alpine`.
- NestJS `12.6.3`, Prisma `7.10.1`, TypeScript `5.9.3`.

## Checks and results

The pinned binaries were invoked using the Node 24.24.0 executable and npm 12.2.3 CLI already present in the local npm cache. The project `.env` contains only local placeholder credentials and is ignored by Git.

| Command | Result |
|---|---|
| `docker compose up -d --wait postgres` | Passed; local disposable PostgreSQL became healthy. |
| `npm ci` | Passed from the pinned lockfile; installed 363 packages, audited 364 and found 0 vulnerabilities. |
| `npm run prisma:migrate:dev -- --create-only --name policy_foundation` | Passed; generated migration `20261213075449_policy_foundation`. |
| `npm run prisma:migrate:deploy` | Passed on the Phase 0 database; applied Phase 1 migration. |
| `npm test` | Passed; 14 tests, 0 failures. |
| `npm run lint` | Passed. |
| `npm run typecheck` | Passed. |
| `npm run prisma:validate` | Passed. |
| `npm run test:db` | Passed; disposable probe plus synthetic policy/version/audit persistence, immutable-row, lifecycle-transition and single-active-version checks. |
| `npm run check` | Passed after clean install and fresh-volume migration replay; formatting, lint, typecheck, all 14 tests, build, Prisma validation and database smoke. |
| `npm audit` | Passed; 0 vulnerabilities reported. |
| `docker compose down -v` then `docker compose up -d --wait postgres` | Passed; deleted only this project’s disposable local Postgres volume and recreated a healthy empty service. |
| `npm run prisma:migrate:deploy` on fresh volume | Passed; both Phase 0 and Phase 1 migrations applied. |
| `npm run test:db` on fresh volume | Passed; both database smoke scripts passed with synthetic data. |

The final `npm run check` was run after the clean-volume replay and clean `npm ci`. `npm audit` also passed separately with zero vulnerabilities. CI workflow was inspected but not run remotely. npm emitted the host-level warning `Unknown env config "global-ignore-file"`; it did not affect command results.

## Review and limitations

An independent read-only review confirmed the composite foreign keys, fail-closed admin boundary, and identified the migration-level immutability and single-active constraints as acceptance requirements. Those constraints were added and verified by the database smoke. Review also noted that deterministic ordering must not imply a winner for equal-ranked candidates; the API reports those groups as unresolved conflicts. Its extension-validator review prompted recursive JSON validation of registered schema outputs; a nested `Date` transform is rejected by the added test. `sourceSystem` is used as the subject’s service scope based on the supplied handoff semantics.

No authenticated policy admin API is exposed. No real policy content is seeded, and no decision, violation threshold, sanction, activation rule, assessment provider, case, evidence workflow, enforcement adapter, appeal, or service integration is implemented. Runtime deployment, remote CI, and production credentials were not used. The local app DB role owns the schema and is not a hardened runtime-only role; do not reuse it for production or enable administration until DDL/migration privileges are separated from runtime DML.

## Next action

Phase 2: implement case and evidence foundations only after privacy purpose, evidence fields, retention/deletion, reviewer roles and source ownership are resolved. Do not activate policies or integrate source services as part of that work.
