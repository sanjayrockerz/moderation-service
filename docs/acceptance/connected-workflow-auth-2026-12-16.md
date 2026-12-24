# Connected workflow and service authentication

## Baseline

The Moderation checkout at `C:/Users/motis/Downloads/moderation service`
was on `master` without a HEAD. Project files were untracked. Existing work
was preserved. Node 24.24.0 and npm 12.2.3 were used through the pinned
toolchain. No other repository was changed.

## Implemented

- Added a loopback-only, opt-in synthetic workflow route in
  `src/modules/workflow`. It authenticates before intake and invokes the
  existing case, context, assessment, TEST_ONLY policy and decision workflow.
- Added `src/modules/service-auth` with pinned RS256 verification, issuer,
  audience and expiry checks, and server-owned operation/source grants.
  Denied and allowed attempts are recorded before workflow access. An audit
  failure denies access. Caller identity is never taken from the request body.
- Added an opt-in reference-only synthetic context source and TEST_ONLY
  policy fixture. No source retrieval or enforcement adapter is registered.
- Added case linkage and a case revision snapshot to the decision ledger.
  The Prisma writer locks the case and rejects a changed or closed case before
  inserting a new decision. Existing records retain null linkage.
- Added migration `20261216120000_service_access_audit` for the append-only
  access audit and nullable decision linkage. The new database smoke is included
  in `npm run test:db`.
- Fixed an existing Prisma unique-key projection that passed extra fields to
  `findUnique`. Set PostgreSQL connections to UTC for consistent timestamp
  handling on Windows and Linux.

## Verification

The final successful command was

```powershell
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "npm run format && npm run prisma:generate && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit"
```

It exited 0. Formatting, lint, typecheck, build, Prisma generation and schema
validation passed. Tests passed 102/102 with zero failures. npm audit reported
zero vulnerabilities. The new tests exercise signed credentials, ungranted
subjects, audit failure, synthetic Nest composition, replay and conflict,
case linkage, interrupted-write retry and a mocked stale-case check.
The initial lint run found an unused import. An initial test run exposed
missing Nest provider exports/imports. Both were fixed before the final run.

Docker inspection returned a missing `dockerDesktopLinuxEngine` named pipe.
An installed PostgreSQL 18.6 binary was available. A fresh loopback-only
cluster was initialized with random credentials and a separate non-superuser
`moderation_app` role. The successful database was
`moderation_2bf08978955b431fa2d37185b195061f_validation` on port 56964.
The following command passed with that explicit disposable `DATABASE_URL`.

```powershell
npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "npm run prisma:migrate:deploy && npm run test:db"
```

All 20 migrations applied and all eight smoke scripts passed. The role
`moderation_app` owned the disposable database without superuser, database
creation or role creation privileges.

The new smoke starts the actual Nest app, verifies denied and allowed audit
records, checks immutable audit and stale-case fencing, closes the application
and starts it again against the same database. Replay returned the original
decision identity. This proves local application restart recovery, without
proving an operating-system process restart, Community integration or production
operation. The new smoke also checks a stale case revision against PostgreSQL.

The first isolated run failed on a non-UTC PostgreSQL timezone. Connection
options were corrected and all seven existing smokes passed. The new smoke
then exposed the Prisma unique-key projection error and a missing correlation
middleware in the test harness. Both were fixed before the final full run.
All clusters created for diagnosis were stopped and retained under the
Windows temporary directory. No existing PostgreSQL service was changed.

## Score and gates

M1 automated tests rise from 0.5 to 1.0 for the verified local authority
workflow and database-backed invariants. M1 rises from 45% to 55%.
The unchanged weights give 535 / 12 = 44.58% overall, up from 43.75%.
M1–M7 is 297.5 / 7 = 42.5%, up from 41.07%. M4 remains 32.5% and M9
remains 32.5%. Synthetic context does not establish a live source or identity
resolution. Security tests do not grant approval.

Next, obtain Security and service-owner approval for production issuer,
key rotation, transport, grants and audit access. Source-owner, privacy and
product approvals remain required for real context and report consumption.
Policy activation and enforcement remain disabled.
