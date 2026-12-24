# Phase 0 acceptance record

**Status: PASS (local foundation only).** Phase 0 repository, application shell, security defaults, and disposable PostgreSQL/Prisma persistence are in place. No moderation features, Chat/Community integrations, external service calls, deployments, commits, or pushes were made.

## Baseline and preservation

- Before edits, this folder contained the seven foundation documents plus the supplied handoff Markdown, ZIP, and extracted review package; it was not a Git repository. `git status`, `git log`, and `git branch` each returned `fatal: not a git repository`.
- Initialized Git because no `.git` directory existed. Current branch is `master`, with no commits. Existing supplied documents and review files remain present and unmodified except for the requested README update and the AGENTS Phase 0 scope correction. The six remaining architecture/requirements/contract/plan/open-decision documents were left unchanged.
- `.env` contains only copied local placeholder values and is ignored by Git. No secrets or user data were added. No commit was created.

## Pinned toolchain

| Component | Pin / observed version | Rationale or note |
|---|---|---|
| Node.js | `24.24.0` (`.nvmrc`, `.node-version`, `engines`) | Active LTS; meets Prisma ORM 7 requirement and is the recommended Prisma line. |
| npm | `12.2.3` (`packageManager`, `engines`, lockfile) | Meets Node 24.15+ requirement; reproducible lockfile install. |
| NestJS | `12.6.3` exact package versions | Node requirement `>=20.11`, compatible with pinned runtime. |
| Prisma ORM / client / PostgreSQL adapter | `7.10.1` exact | Stable Prisma 7; PostgreSQL adapter required for direct PostgreSQL connections. |
| TypeScript | `5.9.3` exact | Meets Prisma 7 TypeScript requirement. |
| PostgreSQL local image | `postgres:18-alpine`; runtime reported `18.7` | Local disposable major-version line; loopback-only host port. |
| Docker / Compose / psql | Docker `29.8.0`; Compose `5.5.1`; psql `18.6` | Observed local tools. |

Compatibility checked against official release/requirements documentation: [Node.js release status](https://nodejs.org/en/about/previous-releases), [Prisma ORM 7 system requirements](https://www.prisma.io/docs/orm/v7/reference/system-requirements), and [NestJS installation requirements](https://docs.nestjs.com/first-steps). Prisma 8 remained a release candidate in the documentation checked, so Phase 0 uses stable Prisma 7.

## Changes

- Initialized Git without a commit; added lockfile and ignore rules for local secrets/build output.
- Added small ESM NestJS shell with validated environment, JSON framework logs, correlated request completion logs, Helmet, 32 KiB JSON body limit, strict validation defaults, disabled CORS, hidden Express banner, and graceful shutdown hooks.
- Added `GET /health/live` and database-backed `GET /health/ready`; database errors return generic 503 without connection details.
- Added Prisma PostgreSQL adapter, one `foundation_probe` table, and migration `20261213062602_phase0_foundation`.
- Added local Docker Compose PostgreSQL with loopback bind `127.0.0.1:54329`, separate bootstrap and app roles, and app-owned `moderation_dev` and `moderation_shadow` databases. The app role is not superuser and has no cluster `CREATEDB`/`CREATEROLE` privileges. The database daemon runs as the image's `postgres` user. Both databases are disposable local data only.
- Added `.env.example`, unit/HTTP tests, format/lint/typecheck/build/schema/database commands, and a GitHub Actions workflow using the same disposable Compose database.
- Added a narrow `effect@3.22.1` override after the first dependency audit reported a Prisma configuration transitive advisory. Final `npm audit` reports zero vulnerabilities.

## Commands and results

Commands below were run in `C:\Users\motis\Downloads\moderation service`, using Node `24.24.0` and npm `12.2.3`. The pinned runtime/package manager were invoked through the npm cache because the machine's default Node was `26.8.1`; the running build/test commands resolved the pinned Node first on `PATH`.

- `npx --yes --package=node@24.24.0 --package=npm@12.2.3 -c 'node --version && npm --version'` → `v24.24.0`, `12.2.3`.
- `docker pull postgres:18-alpine` → succeeded; local image resolved to PostgreSQL 18.7.
- `Copy-Item .env.example .env; docker compose up -d postgres; docker compose ps` → succeeded; container healthy on `127.0.0.1:54329`.
- `npm install` → lockfile created; `npm ci` → **passed**, installed 363 packages and audited 364 with **0 vulnerabilities**. Final `npm audit` → **0 vulnerabilities**. Npm 12's install-script allowlist is committed in `package.json` for only `esbuild@0.28.2`, `prisma@7.10.1`, and `@prisma/engines@7.10.1`.
- `npm run prisma:generate` → Prisma Client 7.10.1 generated.
- `npm run prisma:validate` → schema valid.
- `npm run prisma:migrate:dev -- --name phase0_foundation` → migration created and applied successfully to the disposable database. After deleting only the project's synthetic local volume and starting a fresh one, `npm run prisma:migrate:deploy` → the checked-in migration applied successfully; the DB smoke test passed again. The container was stopped after acceptance with `docker compose stop postgres`; the disposable volume is retained for the next local run.
- `npm run prisma:format` and `npm run format` → succeeded. Prettier is scoped to source/config files; Prisma schema uses Prisma's formatter and SQL migration validation uses Prisma.
- `npm run check` → **passed**: format check, ESLint, TypeScript typecheck, 8/8 unit and HTTP tests, build, Prisma validation, and actual database smoke. The smoke connected as the app role and inserted, read, and deleted one synthetic probe row.
- `npm start` → compiled service started successfully on `127.0.0.1:3000`; actual `GET /health/live` returned 200 and echoed a valid request UUID; actual `GET /health/ready` returned 200 with PostgreSQL available. Request completion logs included correlation ID and status.
- Docker role/database queries → `moderation_app` has `rolsuper=false`, `rolcreatedb=false`, `rolcreaterole=false`; it owns only `moderation_dev` and `moderation_shadow` among the service databases.
- `docker compose exec -T postgres ps -o user,pid,args` → PostgreSQL server processes run as `postgres` (only the one-shot `ps` command runs as container root).
- The local npm installation emitted a user-level warning for `global-ignore-file`; project commands still succeeded. No repository config relies on that setting.

A first test run caught and fixed two foundation defects before acceptance: test-runtime constructor injection is now explicit, and health endpoints were exercised over HTTP. A first PostgreSQL 18 startup exposed its changed data-volume path; Compose now mounts `/var/lib/postgresql`, and only the newly created empty project volume was recreated.

## CI and limits

The GitHub Actions workflow was added but has not run remotely because no repository remote/push was configured or authorized. The local `npm run check`, Compose DB, Prisma migration, actual HTTP probes, app-role privilege query, and server start/stop were exercised. Runtime verification is local and disposable; no production configuration or services were accessed.

A clean `npm ci` lockfile verification succeeded. The GitHub Actions workflow has been added but awaits its first remote run.

## Phase 1 prerequisite and next action

Phase 0 passes locally; Phase 1 is recorded separately in [the Phase 1 acceptance record](phase-1-acceptance.md). Policy administration and production access remain gated on trusted authorization and separating migration-owner privileges from runtime DML. Product/Trust & Safety must still approve conduct taxonomy, contextual policies, sanctions and applicability before any policy activation; those unresolved decisions remain listed in [open decisions](open-decisions.md).


