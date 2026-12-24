# Step 0–2 acceptance: baseline, Community handoff and decision workflow

Date: 2026-12-15. Scope: local synthetic work only. This record reflects checks run during the resumed session; prior acceptance records are historical evidence and are not treated as rerun checks.

## Repository baseline and inputs

| Repository/input          | Observed baseline                                                                                                                                                                                                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Moderation                | `C:\Users\motis\Downloads\moderation service`; branch `master`; no commit/HEAD; existing repository files are untracked. No reset, clean, commit or push occurred. Existing work was preserved.                                                                                                             |
| Moderation toolchain      | `.nvmrc` / package metadata pin Node `24.24.0`, npm `12.2.3`; checks used those exact versions.                                                                                                                                                                                                             |
| Community                 | `C:\Users\motis\Downloads\community`; branch `codex/community-release-closure-20261212`, commit `bc70dbc91aff4996438135690c1727c76354951a`; Git worktree clean when inspected. Community pins Node `22.23.3`; this task did not run its producer or modify its repository.                                  |
| Audit package             | MOD-0 initial summary, MOD-0R architecture handoff, MOD0R-01 through MOD0R-10 and `Original-audit-index.md` are present under `Moderation-Handoff-Review/Chalant-Moderation-Handoff/audit/`. The twelve original MOD-0 reports (`MOD0-00` through `MOD0-11`) are not present; the index is not the reports. |
| Other source repositories | Chat and Profile source were not available in the inspected workspace. No source/runtime claim about those services was revalidated.                                                                                                                                                                        |
| Architecture/requirements | The seven foundation documents, Phase 0–4 records, prior implementation acceptances, scorecard and tracker are present. M1–M12 remain the approved architecture; detailed wire contracts remain proposals.                                                                                                  |

## Step 0: M0 evidence and M1–M12 baseline

The available MOD-0/MOD0R documents are documentary/source-audit evidence. They do not establish current build, runtime, deployment, privacy approval or production behavior. For this task, source revalidation was limited to the current Community producer and the current Moderation implementation. Original MOD-0 coverage remains `0/12` reports; no absent report contents were inferred.

| M0 evidence dimension     | Status                                                                                                             |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Implementation            | Discovery/audit package documents exist; original 12 MOD-0 reports absent. No M0 implementation score is assigned. |
| Automated tests           | Not applicable to audit completeness; none of the missing original reports can be treated as test evidence.        |
| Runtime                   | Unknown for the source services; not inferred from audit text.                                                     |
| Security/privacy approval | Not established by the source audit. Separate production approval gates remain open.                               |
| Operations                | Not established by this source review.                                                                             |
| Owner acceptance          | No new M0 owner acceptance recorded in this task.                                                                  |

Current Community source at the branch/commit above shows `CommunityReportService.createReport` creates the report and outbox row in one Prisma transaction. The event uses `community.report.submitted`, version `1.0`, `sourceService: community-service`, an event ID and `occurredAt`. Its payload includes report ID, Community ID, reporter ID, reason, priority and submission time. Report text/evidence are not in that event. The report concerns a Community entity; no user/message subject was invented. These are source-verified observations only. The producer, broker and Community database were not run.

M1–M12 values below are the current scorecard dimension values (`Implementation / Tests / Runtime / Security-privacy / Operations / Owner acceptance`). They are the unchanged baseline and current values; the added source-shaped synthetic test did not meet a rubric threshold to move any dimension.

| Decision |   I |   T |   R | S/P |   O | Owner | Weighted score |
| -------- | --: | --: | --: | --: | --: | ----: | -------------: |
| M1       | 0.5 | 0.5 | 0.5 | 0.5 |   0 |   0.5 |            45% |
| M2       | 0.5 | 0.5 | 0.5 | 0.5 |   0 |   0.5 |            45% |
| M3       | 0.5 | 0.5 | 0.5 | 0.5 | 0.5 |     0 |            45% |
| M4       | 0.5 | 0.5 | 0.5 |   0 |   0 |     0 |          32.5% |
| M5       | 0.5 | 0.5 | 0.5 |   0 |   0 |     0 |          32.5% |
| M6       | 0.5 | 0.5 | 0.5 | 0.5 |   0 |     0 |            40% |
| M7       | 0.5 |   1 | 0.5 |   0 |   0 |   0.5 |          47.5% |
| M8       | 0.5 | 0.5 | 0.5 | 0.5 | 0.5 |   0.5 |            50% |
| M9       | 0.5 | 0.5 | 0.5 |   0 |   0 |     0 |          32.5% |
| M10      | 0.5 |   1 | 0.5 |   0 |   0 |     0 |          42.5% |
| M11      |   1 |   1 | 0.5 | 0.5 | 0.5 |   0.5 |          72.5% |
| M12      | 0.5 | 0.5 | 0.5 | 0.5 |   0 |     0 |            40% |

Arithmetic: M1–M12 `525 / 12 = 43.75%`; M1–M7 `287.5 / 7 = 41.0714%` (41.07%). M8–M12 rows sum to `237.5`, not `227.5` as an earlier supplemental scorecard note stated; the row sum reconciles to 525. The scorecard note has been corrected without changing a score or rubric.

## Steps 1–2: implemented behavior

- Added `WorkflowModule` and `SyntheticCommunityDecisionWorkflowService` to the Nest application composition. The service orchestrates strict synthetic intake, case/evidence-reference association, M4 context request, assessment, TEST_ONLY policy evaluation, decision record and metadata-only audit/history through existing ports.
- Added a typed `INTAKE_NOT_READY` outcome. Pending/unavailable/rejected intake does not proceed to decisioning.
- Expanded the strict synthetic handoff schema to validate source service, event type, source version and ISO event time as well as event/report/Community references. It has no reporter ID, reason, priority, report text, evidence, attachment or content fields.
- Added nullable inbox provenance columns and a check constraint in migration `20261215130000_community_inbox_source_metadata`. New rows store source metadata. Existing rows are not backfilled; rows with all-null provenance remain unclassified and are excluded from the due-retry query. Partially populated/invalid metadata is rejected by the repository mapper.
- Added synthetic source-shaped projection and vertical-slice tests through the actual Moderation Nest test composition, plus a typed pending-outcome regression test. The composition uses in-memory/test adapters. This is **synthetic in-process runtime evidence**, not a paired Community producer, broker, durable database workflow or process-restart result.
- No public decision-workflow route, source adapter, policy activation or enforcement dependency/path was added. The existing authenticated local synthetic case route remains default-off and unavailable in production.

The source event contains no entity/source revision or separate correlation ID. The synthetic test uses `synthetic:revision:1` only as a fixture and maps event ID to the local idempotency reference. Production semantics for revision/correlation are unresolved.

## Verification run

| Command                                                                                                                                                                                                                            | Result                                                                                                                                                                    | Evidence scope                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npx.cmd --yes --package=node@24.24.0 --package=npm@12.2.3 -c "node --version && npm --version && npm run format:check && npm run lint && npm run typecheck && npm test && npm run build && npm run prisma:validate && npm audit"` | **PASS**; Node `v24.24.0`, npm `12.2.3`; format, lint, typecheck and build succeeded; **87/87 tests passed**; Prisma schema validated; audit found **0 vulnerabilities**. | Local repository checks. Build ran Prisma generation. Not database migration/runtime evidence.                                                                                                                                                                                                                       |
| `docker compose -f docker-compose.yml -p moderation-step02-20261215a ps`                                                                                                                                                           | **BLOCKED**; Docker API pipe `//./pipe/dockerDesktopLinuxEngine` unavailable.                                                                                             | Isolated project state could not be queried.                                                                                                                                                                                                                                                                         |
| `Test-NetConnection 127.0.0.1 -Port 54331` and port `54329`                                                                                                                                                                        | Both **unreachable**.                                                                                                                                                     | The disposable target and existing local development endpoint were not reachable. No connection was made.                                                                                                                                                                                                            |
| `npm run test:db` (7 scripts)                                                                                                                                                                                                      | **NOT RUN**.                                                                                                                                                              | Docker-backed DB unavailable; did not substitute the automatic PostgreSQL 17 Windows service or touch port 54329.                                                                                                                                                                                                    |
| Fresh migration replay / Prisma migration status                                                                                                                                                                                   | **NOT VERIFIED**.                                                                                                                                                         | The project/database migration history could not be inspected with Docker stopped. The previous interrupted run started `migrate deploy` but did not produce a result; current applied migration count/state is unknown. There are 19 migration directories in the repository, including the new metadata migration. |
| Community producer/unit/paired runtime                                                                                                                                                                                             | **NOT RUN**.                                                                                                                                                              | Source was inspected only. No real Community event, source process, broker or Community database was used.                                                                                                                                                                                                           |

The exact database created in the previous interrupted attempt was `moderation_step02_validation_20261215a`, owner `moderation_app`, in Compose project `moderation-step02-20261215a` with the dedicated port 54331. That setup output recorded database creation and ownership. Because Docker is now unavailable, its current container, volume and migration history cannot be re-confirmed. Docker was not started: the machine also has unrelated restart-policy containers, so starting the daemon could affect them. No cleanup or corrective migration was attempted under ambiguous state. The local PostgreSQL 17 service was not used.

## Score and evidence gates

| Decision |    Before |     After | Reason                                                                                                                                                        |
| -------- | --------: | --------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1       |       45% |       45% | Test suite grew, but the broad automated-test dimension remains partial; no DB-backed new workflow, production decision authority or domain handoff verified. |
| M2       |       45% |       45% | Strict local source metadata tests do not establish cross-service compatibility runtime/governance.                                                           |
| M3       |       45% |       45% | TEST_ONLY evaluator/activation evidence unchanged.                                                                                                            |
| M4       |     32.5% |     32.5% | Synthetic test composition only; no source/privacy approval or live source adapter.                                                                           |
| M7       |     47.5% |     47.5% | Database-backed inbox checks for the new migration were blocked; no paired source-to-durable-inbox runtime.                                                   |
| M8–M12   | unchanged | unchanged | No in-scope evidence change.                                                                                                                                  |

Overall remains `525/12 = 43.75%`; M1–M7 remains `287.5/7 = 41.07%`. Requirements/test counts are supplemental and do not replace the weighted score.

## Open approvals and next evidence

- Community source owner, product, privacy and security owners must approve the exact minimized contract, allowed purpose/fields, auth, idempotency/correlation, revision semantics and retry/acknowledgement boundary before a real event consumer is built or enabled.
- Operations owner must approve local paired runtime/reconciliation, observability and rollback evidence for the integration.
- Product/privacy/legal/Trust & Safety decisions remain unresolved as recorded in `docs/phase-2-readiness.md` and `docs/open-decisions.md`.
- Database verification is technically blocked by Docker being stopped and the interrupted migration state being unknown. Do not use port 54329 or the Windows PostgreSQL service as a substitute.

**Next action:** Have Docker Desktop made available without restarting unrelated containers, then inspect `moderation-step02-20261215a` and `moderation_step02_validation_20261215a` migration history before continuing with fresh replay and all seven DB smoke scripts. Keep live Community consumption disabled.
