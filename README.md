# Chalant Moderation

One platform-level Moderation service, built as a NestJS/TypeScript modular monolith with PostgreSQL/Prisma as its authoritative store. Phase 0 provides the service shell and disposable PostgreSQL setup. Phase 1 adds typed moderation contracts and versioned policy metadata; policy activation remains disabled. Phase 2 adds authenticated, synthetic-only local case/evidence workflows. Phase 3 adds internal synthetic enforcement coordination with inert test adapters only. None of these phases authorizes production data, real domain actions, or integrations.

## Architecture and evidence

M1–M12 remain the approved architectural direction. Detailed integration contracts remain proposals. MOD-0/MOD-0R observations are source-audit claims only, not runtime/build verification. The supplied receiving ZIP manifest was verified; it includes MOD0R-01 through MOD0R-10 and the initial MOD-0 summary. The original twelve MOD-0 documents are absent from the package, as recorded in [open decisions](docs/open-decisions.md).

Read [architecture](docs/architecture.md), [requirements and domain model](docs/requirements-and-domain-model.md), [integration contracts](docs/integration-contracts.md), [gated implementation plan](docs/implementation-plan.md), and [open decisions](docs/open-decisions.md). See the [Phase 0 acceptance record](docs/phase-0-acceptance.md), [Phase 1 acceptance record](docs/phase-1-acceptance.md), [Phase 2 readiness record](docs/phase-2-readiness.md), and [ongoing progress tracker](docs/progress.md).

## Toolchain

- Node.js `24.24.0` LTS (`.nvmrc`, `.node-version`).
- npm `12.2.3` (`packageManager`, lockfile, `engines`, `.npmrc`).
- NestJS `12.6.3`, TypeScript `5.9.3`, Prisma ORM `7.10.1`, PostgreSQL 18 (local container image `postgres:18-alpine`). All application package versions are exact in `package.json` and lockfile.

Node 24 LTS is Prisma's recommended supported line and meets Prisma ORM 7's Node requirement; Nest 12 supports Node 20.11+. npm 12.2.3 supports Node 24.15+. This project uses the current pinned Node 24.24.0 and npm 12.2.3. Check official compatibility before changing pins.

## Local setup

Prerequisites: Docker Desktop with Linux containers and Node 24.24.0. Install/pin npm with `npm install --global npm@12.2.3`, then verify `node --version` and `npm --version`. No Redis, Kafka, inference service, paid API, GPU or cluster is needed.

```powershell
Copy-Item .env.example .env
# Keep the provided values for local disposable use. They are placeholders, not secrets.
npm ci
npm run prisma:generate
docker compose up -d postgres
docker compose ps
npm run prisma:migrate:deploy
npm run check
npm run start:dev
```

The database binds only to `127.0.0.1:54329`. Docker initializes a bootstrap account, then creates a separate `moderation_app` role and two dedicated logical databases (`moderation_dev` and `moderation_shadow`) owned by that application role. The app role has no cluster-level privilege. Prisma uses the explicit shadow database for development migrations. The committed placeholders are local-only; `.env` is ignored. Never use these values or configuration for shared/staged/production systems.

The local case API is disabled by default. To use it only with synthetic fixtures, generate distinct tokens (at least 32 characters) for the roles you need, set `SYNTHETIC_CASES_ENABLED=true` and `LOCAL_SYNTHETIC_ADMIN_TOKEN`, `LOCAL_SYNTHETIC_REVIEWER_TOKEN`, and/or `LOCAL_SYNTHETIC_OBSERVER_TOKEN` in the ignored `.env`, then start on the default loopback bind. For example, generate a token with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Enabling these APIs on a non-loopback address or in production is rejected. Never use real content, reports, identities, or evidence here. The local roles and case lifecycle are test mechanics, not production policy. See [Phase 2 readiness](docs/phase-2-readiness.md) for endpoints, assumptions, test matrix, and owner decisions that remain blocked.

Health endpoints: `GET http://127.0.0.1:3000/health/live` reports process liveness; `GET http://127.0.0.1:3000/health/ready` checks PostgreSQL and returns 503 without leaking connection details when unavailable. Request IDs are accepted only as UUIDs or generated; logs contain method/status/duration/request ID and omit request bodies and query strings. CORS stays disabled; Helmet security headers and strict input validation are enabled.

`npm run check` runs format check, lint, typecheck, unit tests, build, Prisma schema validation and a real database smoke test that connects, inserts, reads and deletes one synthetic probe row. Use `npm run prisma:migrate:dev -- --name <migration_name>` when introducing a new local schema migration. To stop the disposable database, use `docker compose down`; add `-v` only when you intentionally want to delete its local synthetic database volume.

## Scope and next gate

The optional `POST /internal/synthetic/community-reports/process` route connects
synthetic intake, reference-only context, TEST_ONLY assessment and policy evaluation,
and the decision ledger. It is disabled by default, restricted to loopback in
development/test, and unavailable in production. It never dispatches enforcement.
Enable it only with the documented local case gate and a pinned service-auth
public key, issuer, audience and server-owned grants. See
[service authentication and recovery](docs/service-auth-and-workflow.md).
The [connected workflow acceptance](docs/acceptance/connected-workflow-auth-2026-12-16.md)
records disposable PostgreSQL migration and application restart verification.

Phase 1 adds policy definitions, immutable snapshots, status/audit records, precedence/scope primitives, and normalized typed contracts only. Phase 2's case APIs accept synthetic-only metadata and evidence references, with no content bodies or source retrieval. Phase 3's internal coordination service has no HTTP route and its test adapters only record inert in-memory markers; execution defaults disabled and authorization denies by default. Retention/legal-hold gates remain disabled because their rules are unresolved. Production case/evidence use, policy activation, real enforcement, appeals, and every integration require their own approval gates. See the [Phase 1 acceptance record](docs/phase-1-acceptance.md), [Phase 2 readiness/acceptance record](docs/phase-2-readiness.md), and [Phase 3 local acceptance](docs/phase-3-acceptance.md) for exact checks and limitations.



