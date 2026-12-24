# Local handoff reconciliation — 2026-12-18

## Result

The synthetic Moderation receiver now distinguishes durable case acceptance from decision recording. A submitting workload is bound to the inbox entry and must match on replay and status lookup. Replacing a principal does not silently transfer ownership of old entries. Previously unbound rows return `RECONCILIATION_REQUIRED`; the migration does not infer a principal.

The status response reports `NOT_CHECKED`, `INCOMPLETE_CONTEXT`, `NOT_RECORDED`, or `RECORDED` for the decision stage. Recorded status uses an exact caller, case, request, subject, source and revision lookup. An interrupted workflow can be retried by the original authorized service with the same request. Case acceptance means the case exists. It does not mean a decision has been recorded. No background retry worker or source-owned outbox is introduced.

## Changed paths

- `src/modules/local-integrations/local-source-inbox.repository.ts`, `local-source-workflow.service.ts`, and `local-source.controller.ts` bind the submitter and expose separate status.
- `src/modules/decisioning/application/decision.repository.ts` and `synthetic-decision-workflow.service.ts` define the scoped lookup.
- `src/modules/decisioning/infrastructure/prisma-synthetic-decision.repository.ts` and `test-only-in-memory-decision.repository.ts` implement it.
- `prisma/schema.prisma` and migration `20261217120000_local_inbox_submitter_binding` add the nullable binding.
- `scripts/local-integrations-db-smoke.ts` tests interruption after case linkage, replay, replacement-principal denial and unbound legacy behavior.
- This acceptance record, progress, scorecard and integration notes were updated.

## Verification

Node v24.24.0, npm 12.2.3, PostgreSQL 18.6. A new isolated loopback cluster on port 63980 was used. Final fresh database `moderation_faa458f3317f418db742a1b9da5fd098_validation` was owned by `moderation_app`. The cluster was stopped after verification.

| Command | Result |
| --- | --- |
| `npm run prisma:generate` | PASS |
| `npm run prisma:migrate:deploy` | PASS, 23 migrations from empty |
| `npm exec -- prisma migrate status` | PASS, 23 applied, up to date |
| `npm run format:check` | PASS |
| `npm run lint` | PASS |
| `npm run typecheck` | PASS |
| `npm run test` | PASS, 107/107 |
| `npm run build` | PASS |
| `npm run prisma:validate` | PASS |
| `npm run test:local-integrations-db` | PASS, targeted regression |
| `npm run test:db` | PASS, 9/9 smoke scripts on final fresh database |
| `npm audit` | PASS, 0 vulnerabilities |
| `git diff --check` | PASS, limited because this repository has no HEAD and files are untracked |

An initial DB suite failed because the test tried to configure two principals for one source, which the configuration correctly rejects. The test was changed to use a separate server configuration for the replacement principal. The targeted test and full suite then passed. Earlier disposable databases `moderation_22cb8eb78cf34a4499a6f1e12eb24a25_validation` and `moderation_cbc29e984264429e9779182e2810bdbc_validation` were confined to the same stopped cluster.

## Score and remaining work

The unchanged rubric remains 545/12 = 45.42% overall and 307.5/7 = 43.93% for M1–M7. The new local evidence improves recovery semantics without completing a previously partial score dimension. No owner, operations, privacy or production integration approval was awarded.

The source-owned transactional outbox, source-side revision and authorization checks, and full paired service runtime remain outstanding. An acknowledged source must arrange retry or reconciliation of `NOT_RECORDED` decisions; there is no autonomous recovery scheduler. Existing unbound rows require an explicit local reconciliation decision. Real consumption, policy activation and enforcement remain disabled. No external repository was modified and no commit, push or deployment occurred.
