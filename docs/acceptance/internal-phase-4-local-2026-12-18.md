# Internal Phase 4 acceptance — 2026-12-18

**COMPLETE for local synthetic scope.** Phase 5 starts after this gate.

| Requirement | Evidence |
| --- | --- |
| Durable operation, receipt fencing, retry and unknown outcomes | enforcement repository/service, enforcement unit and DB smoke; generation mismatch rejected, three-attempt local bound, timeout leaves outcome unknown |
| Independent appeal and pending correction | appeal domain and appeal DB smoke, independent reviewer, receipt matching and immutable audit |
| Default-deny identity and audit ordering | identity-resolution tests and synthetic-readiness DB smoke; source namespaces alone do not prove cryptographic derivation |
| Shadow proposal isolation | new synthetic shadow service reads stored decision, persists one immutable proposal, no dispatcher; core DB smoke covers concurrent replay, invalid action and update rejection |
| Simulated transfer and rollback | rollout ledger stores comparison outcomes, blocks timeout/stale/partial/unavailable comparisons; rollout unit and DB smoke cover replay and rollback |

Commands run with Node 24.24.0 and npm 12.2.3. PostgreSQL 18.6 ran on isolated loopback port 56325, database moderation_8d65b3afb2454ed7b349050c3ad2e2a9_validation, owner moderation_app. Docker context desktop-linux could not connect; no containers were changed.

- npm run prisma:generate, npm run prisma:migrate:deploy: passed, 27 migrations applied from empty.
- npm run format:check, npm run lint, npm run typecheck, npm test: passed, 116 tests, 0 failed.
- npx-equivalent local tsx scripts/enforcement-db-smoke.ts, scripts/appeal-db-smoke.ts, scripts/synthetic-readiness-db-smoke.ts and scripts/core-engine-db-smoke.ts: passed.
- Initial core smoke failed on missing explicit Nest injection metadata under tsx; added explicit injection and reran successfully. An interrupted shell also stopped the temporary cluster; verified its identity and restarted only that cluster before rerunning.

No live enforcement, identity resolution, production policy or authority transfer was enabled. Production owner approvals remain deferred.
