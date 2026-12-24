# Whole-repository audit — 2026-12-15

## Executive result

The repository is a substantial, organized local foundation for a Moderation modular monolith. It has typed policy, case, context, assessment, decision, intake, appeal, and enforcement-coordination areas, PostgreSQL/Prisma schemas and migrations, strict local gates, an authenticated synthetic case API, CI, and broad synthetic tests. A fresh pinned-toolchain non-database check passed during this audit.

The current M1–M12 score is **43.75%**, using the repository's unchanged dimension weights and row rubric. M1–M7 average **41.07%**. This is a capability-evidence score, not a code-quality grade or production-readiness score. No capability is fully green. The latest synthetic Community-to-decision workflow is in-process test evidence. Its newest migration, durable end-to-end workflow, paired Community producer, and production approvals remain unverified or blocked.

No commit history exists. Git reports `master` with no `HEAD`, and the repository contents are untracked. It is therefore impossible to audit individual recent commits, identify authorship, or compare commits. Historical acceptance records describe the work sequence, but they are not a substitute for Git history.

## Scope and evidence rules

Reviewed repository instructions, README, M1–M12 handoff and available audit package, architecture and domain docs, integration contracts, implementation plan, open decisions, phase records, current scorecard and tracker, source modules, tests, Prisma schema and migrations, database-smoke guards, Compose setup, environment example, package metadata, and CI workflow. The supplied MOD-0 summary, MOD0R-01 through MOD0R-10, and consolidated architecture handoff are present. The twelve original MOD-0 reports are absent (0/12). Their contents were not inferred.

Evidence labels used here distinguish source review, automated test, in-process synthetic runtime, database-backed runtime, paired service runtime, approval, and production evidence. A source audit or unit test does not establish live behavior or approval.

## Repository and toolchain baseline

| Item                        | Observed                                                                                                                          |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Repository                  | `C:\Users\motis\Downloads\moderation service`                                                                                     |
| Branch / HEAD               | `master`; no commit exists                                                                                                        |
| Git worktree                | All repository files are untracked. Existing `.env` is ignored. Its contents were not read.                                       |
| Inventory                   | 158 files excluding generated Prisma client and `node_modules`, before this audit report                                          |
| Pinned toolchain            | Node `24.24.0`, npm `12.2.3` in `.nvmrc`, `.node-version`, and `package.json`                                                     |
| Interactive shell toolchain | Node `v26.8.1`, npm `11.4.1`; checks were run through the pinned Node/npm packages instead                                        |
| Database                    | 19 migration directories. Docker API unavailable during audit. Current migration state for the new validation project is unknown. |
| External repositories       | None were modified or connected during this audit.                                                                                |

## Verification run during this audit

| Command                                                                                                                                                                                                                            | Result                                                                                                                                                          | Evidence scope                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit"` | **PASS**. Node `v24.24.0`, npm `12.2.3`; format, lint, typecheck, build and Prisma validation passed; 87/87 tests passed; npm audit reported 0 vulnerabilities. | Fresh local non-database verification. Build generated Prisma Client. It does not validate a migration against a database or prove deployment behavior. |
| `docker info --format '{{.ServerVersion}}'`                                                                                                                                                                                        | **BLOCKED**. Docker API pipe `//./pipe/dockerDesktopLinuxEngine` was unavailable.                                                                               | No database connection or migration action occurred.                                                                                                    |

The latest acceptance record reports that ports 54331 and 54329 were unreachable and that the seven DB smoke scripts and migration replay for the newly added nullable provenance migration were not run. Earlier acceptance records report successful DB smoke runs for prior migration/code states. Those historical runs do not verify the latest migration or this workflow. No paired Community producer, broker, staging, production, or approval checks ran.

## Architecture and implementation assessment

### What is working well

- The service is one NestJS modular monolith with inward-facing application/domain contracts and Prisma repositories. It avoids adding Redis, Kafka, paid inference, GPU, Kubernetes, or unnecessary services.
- M1–M12 are mapped to a consistent scorecard. Policy, assessment, finding, decision, case, evidence reference, appeal, and enforcement operation are modeled as distinct concerns.
- Strict Zod contracts, synthetic-only references, version checks, bounded payloads, immutable policy/decision records, explicit conflicts, and idempotency are present in the reviewed paths.
- The context port defaults to deny/unavailable. The synthetic workflow has no source retrieval adapter, public decision route, or enforcement dependency.
- The Community handoff projection excludes reporter identity and report content. Its nullable provenance migration avoids inventing provenance for historical rows. Existing unclassified rows are excluded from due retries.
- Local case routes use a guard, fixed synthetic principals, loopback/default-off configuration, and production-mode rejection. Health liveness is separate from readiness, which pings PostgreSQL and returns a generic failure.
- Prisma has a growing append-only migration chain rather than an intentionally rewritten history. Database smoke scripts include a local/dedicated-database guard.
- Tests exercise authorization ordering, context outcomes, policy conflicts, replay/idempotency, append-only behavior, HTTP defaults, synthetic intake, and an actual Nest testing composition.
- CI is configured with read-only repository permissions and pinned Node/npm versions, and includes migration and database checks on its hosted runner.

### Current assurance levels

| Level                                    | Status                             | Evidence and limit                                                                                                                                                |
| ---------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L0 — Repository provenance               | **Incomplete**                     | No commits or clean tracked baseline. All files are untracked, so change attribution and reliable commit-to-commit review are unavailable.                        |
| L1 — Source and architecture             | **Good local foundation**          | Modular boundaries and M1–M12 constraints are visible in source/docs. Audit claims about external services remain source-only.                                    |
| L2 — Static and automated checks         | **Verified locally**               | Pinned formatting, lint, typecheck, all 87 tests, build, Prisma schema validation, and dependency audit passed.                                                   |
| L3 — Application composition             | **Synthetic in-process verified**  | Tests compose Nest modules and run a synthetic vertical slice. This is not a separately booted service with a real database.                                      |
| L4 — Database runtime                    | **Partial / latest state blocked** | Prior records report DB smokes for earlier changes. Current Docker is unavailable, and the newest migration/workflow has no fresh replay evidence.                |
| L5 — Paired source integration           | **Not verified**                   | Community source was inspected in the prior acceptance; producer, transport, and paired durable intake were not run.                                              |
| L6 — Governance and production readiness | **Blocked**                        | Product, privacy, security, source-owner, reviewer, identity, retention, operations, and owner decisions remain open. No production readiness claim is supported. |

## M1–M12 score audit

The established scorecard method is retained. Per-dimension weights are implementation 25%, tests 20%, runtime 20%, security/privacy approvals 15%, operations 10%, and owner acceptance 10%. Each dimension remains 0, 0.5, or 1. The project score is the unweighted mean of the twelve M rows.

| Decision | Implementation | Tests | Runtime | Security / privacy | Operations | Owner acceptance | Weighted |
| -------- | -------------: | ----: | ------: | -----------------: | ---------: | ---------------: | -------: |
| M1       |            0.5 |   0.5 |     0.5 |                0.5 |          0 |              0.5 |      45% |
| M2       |            0.5 |   0.5 |     0.5 |                0.5 |          0 |              0.5 |      45% |
| M3       |            0.5 |   0.5 |     0.5 |                0.5 |        0.5 |                0 |      45% |
| M4       |            0.5 |   0.5 |     0.5 |                  0 |          0 |                0 |    32.5% |
| M5       |            0.5 |   0.5 |     0.5 |                  0 |          0 |                0 |    32.5% |
| M6       |            0.5 |   0.5 |     0.5 |                0.5 |          0 |                0 |      40% |
| M7       |            0.5 |     1 |     0.5 |                  0 |          0 |              0.5 |    47.5% |
| M8       |            0.5 |   0.5 |     0.5 |                0.5 |        0.5 |              0.5 |      50% |
| M9       |            0.5 |   0.5 |     0.5 |                  0 |          0 |                0 |    32.5% |
| M10      |            0.5 |     1 |     0.5 |                  0 |          0 |                0 |    42.5% |
| M11      |              1 |     1 |     0.5 |                0.5 |        0.5 |              0.5 |    72.5% |
| M12      |            0.5 |   0.5 |     0.5 |                0.5 |          0 |                0 |      40% |

Arithmetic: `sum(M1..M12) = 525 percentage points`; `525 / 12 = 43.75%`. M1–M7 sum to 287.5, so `287.5 / 7 = 41.0714%` (41.07%). M8–M12 sum to 237.5. These reproduce the current scorecard. This audit awards no new score because a successful local test run does not close the broad runtime, approval, operations, or owner-acceptance dimensions. The newest migration is also not database-verified.

The supplemental M1–M7 requirement table shows 4/4, 3/3, 2/2, 2/2, 5/5, 5/5, and 5/5 synthetic/local requirements, respectively. Those figures are scoped to test foundations and must not be read as production completion. Each row's caveat and the 41.07% weighted score remain important.

## Findings, ranked by impact

### High — No Git commit baseline exists

`git status` reports `No commits yet on master`, with repository files shown as untracked. No recent commits exist to audit. The acceptance records provide a dated narrative, but cannot prove which exact edits were made together, who authored them, or whether unrecorded changes preceded them. This weakens rollback, review, and forensic traceability. Preserve the files and establish a reviewed baseline commit only when separately authorized.

### High — Newest database migration and workflow are not verified against PostgreSQL

The current migration chain has 19 directories and includes `20261215130000_community_inbox_source_metadata`. The latest acceptance explicitly says migration replay/status and all seven DB smokes were not verified because Docker was unavailable and the previous isolated migration state could not be inspected. Earlier DB pass records apply to earlier code/migration states. Until a fresh isolated database is available, persistence, migration compatibility, and recovery for this latest change remain unknown.

### High — Community intake is a local synthetic seam, not an integration

The current source-shaped contract and Nest test composition are useful local verification. The acceptance record says the producer and broker were not run. Contract approval, event authentication, revision/correlation semantics, source acknowledgement, retry ownership, reconciliation, and runtime pairing remain unresolved. Keep the real consumer disabled until the Community owner, Product, Privacy, and Security approve the minimized contract and Operations approves its runtime/recovery evidence.

### High — Product, privacy, identity, and reviewer rules remain open

`docs/open-decisions.md` leaves conduct taxonomy and sanctions, assessment modes including private DM, evidence access/retention/deletion, legal holds, identity correlation, reviewer authority and separation, appeal eligibility/remedies, outage behavior, quality thresholds, and source contracts open. The local synthetic implementation does not resolve these. Production data, policy activation, real reviewer workflows, identity resolution, and real enforcement must remain gated.

### Medium — Repository instructions lag the current synthetic implementation

`AGENTS.md` still broadly says not to implement assessment providers or appeals without approval, while current modules contain a test-only deterministic assessment provider and a synthetic appeal ledger. Later task/acceptance records authorize these limited local foundations. The mismatch can mislead future contributors. Update the instructions to distinguish permitted synthetic/test-only code from prohibited production providers and workflows, while retaining the approval gates.

### Medium — Production database privilege separation is incomplete

The local initializer creates `moderation_app` as owner of the development and shadow databases. `docs/open-decisions.md` correctly states that production needs a separate migration-owner credential and a DML-only runtime role. This is an explicit release blocker. Do not carry the local owner model into a deployed environment.

### Medium — Scorecard requirement counts are easy to overread

The M1–M7 supplemental table marks every scoped synthetic/local count complete even though the same rows list substantial production blockers. Its caveat is present. Keep the weighted score adjacent and consider wording the count heading so readers understand that it measures local requirement fixtures only.

### Low — Current environment and pins differ

The interactive shell resolves to Node 26.8.1/npm 11.4.1, while the repository requires Node 24.24.0/npm 12.2.3. The audit correctly ran checks through the pinned package versions. Engineers and CI should continue to use the pinned versions to avoid inconsistent local results.

## Recent work, as evidenced by the repository

There are no commits. The dated acceptance records describe an incremental approach across local foundations, policy/domain contracts, cases/evidence, enforcement coordination, appeals, report inbox, and then the current synthetic Community decision workflow. The latest documented work added source/event/version/time fields to a minimized synthetic handoff, nullable inbox provenance columns with no backfill, an `INTAKE_NOT_READY` result, and a Nest-composed synthetic workflow test. The same record explicitly leaves durable validation of that migration blocked. These statements describe recorded work products and checks. They do not establish commit authorship or a paired Community deployment.

The process has good qualities: scope is gated, tests use synthetic fixtures, source-owned data is not copied, migrations are append-only, verification claims are distinguished from approvals, and the latest changes did not inflate the score. Its main weakness is traceability: all work is still uncommitted and the latest database verification is unresolved.

## Next steps, in dependency order

1. Restore access to the dedicated disposable Docker project without starting unrelated services. Inspect the exact project/database and migration history first. If history is ambiguous, stop before applying or resetting anything.
2. Replay all 19 migrations on a fresh disposable database, run `npm run test:db` (seven scripts), and rerun the pinned non-database suite. Record the actual migration count and database identity. Do not use `moderation_dev`, production, or real data.
3. Update the acceptance record with verified migration/persistence evidence for the newest source metadata migration. Reassess M7 only if its complete-dimension threshold is genuinely met. Do not award paired integration or approval credit.
4. Have the Community source owner, Product, Privacy, and Security decide the exact minimized contract, allowed fields/purpose, authentication, source revision and idempotency semantics, acknowledgement point, retry/reconciliation ownership, and rollback. Operations should approve runtime observability and recovery criteria.
5. Align `AGENTS.md` and the supplemental requirement-count wording with current authorized synthetic scope, without weakening production gates.
6. Resolve product and privacy decisions before enabling production assessment, case/evidence access, reviewer roles, identity resolution, retention/deletion, appeals, or policy activation.
7. Before any deployment, design and verify separate migration/runtime database credentials, then complete security review, deployment/rollback, backup/restore, capacity, observability, incident, and named owner acceptance gates.
8. Establish a reviewed version-control baseline only with authorization. At that point, future commit-by-commit work and rollback can be audited reliably.

## Stop assessment

The repository is a credible synthetic engineering foundation and has passing local code-quality checks. It is **not** a verified Community integration, a fully database-verified current build, approved production policy system, or production-ready service. No score changes were made in this audit. No external repository, production system, real data, enforcement action, commit, push, deployment, database, or container was modified.
