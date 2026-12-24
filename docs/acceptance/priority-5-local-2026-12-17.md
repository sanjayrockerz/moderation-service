# Priority 5 local acceptance — 2026-12-17

## Result

PARTIALLY IMPLEMENTED. Moderation has guarded synthetic source-report intake and a transport receipt ledger. The normal Chat report service and repository were executed against a minimal disposable SQL fixture and their minimized output sent to the running Moderation application. The shared Auth signer and Realtime acknowledgement encoder were exercised from pinned source. No full Chat, Messaging, Auth, Profile or Realtime service process was started. No source-owned Chat outbox was available in the inspected report path. Anonymous Chat and Community Messaging remain receiver-only synthetic fixtures. No live integration or owner approval is claimed.

## Changes

- `src/modules/local-integrations/` adds strict contracts, a signed workload guard, local report workflow, durable inbox, and instance-scoped transport receipts. `src/app.module.ts` registers the module.
- `src/config/environment.ts` and `src/modules/service-auth/` validate scoped grants and workload tokens. Existing Community access remains supported.
- `src/modules/decisioning/infrastructure/local-synthetic-policy-fixture.ts` adds a TEST_ONLY fixture.
- `prisma/schema.prisma` and migrations `20261217110000_synthetic_local_source_inbox` and `20261217111000_optional_source_reference` add inbox, event and receipt records with append-only protections. Missing source revision is stored as null.
- `test/local-integrations.spec.ts`, `scripts/local-integrations-db-smoke.ts`, `scripts/paired-chat-report-smoke.ts`, `scripts/chat-source-fixture-loader.mjs`, `scripts/realtime-source-fixture-loader.mjs` and `package.json` provide checks and commands.

## Verification

Commands below use Node v24.24.0 and npm 12.2.3 from the pinned toolchain. The database was an isolated PostgreSQL 18.6 cluster on 127.0.0.1:61633, never the development database. The final fresh database was `moderation_a3c1174f6e0f4c12bd214c50aae1651c_validation` owned by `moderation_app`.

| Command | Result | Evidence |
| --- | --- | --- |
| `npm run prisma:generate` | PASS | Prisma client generated |
| `npm run prisma:migrate:deploy` | PASS | 22 migrations applied from empty database |
| `npm exec -- prisma migrate status` | PASS | 22 migrations, schema up to date |
| `npm run format:check` | PASS | Initial check failed on 5 files; formatted and reran |
| `npm run lint` | PASS | ESLint |
| `npm run typecheck` | PASS | TypeScript |
| `npm test` | PASS | 107 tests, 0 failed, 0 skipped |
| `npm run build` | PASS | Prisma generation and TypeScript build |
| `npm run prisma:validate` | PASS | Schema valid |
| `npm run test:db` | PASS | 9 smoke scripts including local-source and transport tests |
| `npm run test:chat-paired` | PASS | Actual pinned normal Chat report service/repository with a SQL fixture, Auth signer and running Moderation; source outbox absent |
| `npm audit` | PASS | 0 vulnerabilities |
| `npm audit --omit=dev` | PASS | 0 vulnerabilities |
| `git diff --check` | PASS | Repository has no HEAD and files are untracked, so this does not check their contents |

For the database suite, `COMMUNITY_REALTIME_SOURCE_ROOT` pointed to the read-only Community checkout. The paired Chat test used a new `chat_fixture_d65962ea986e47e19b8e5368bc780cb8_test` database owned by `chat_fixture_app`, `CHAT_SOURCE_ROOT` pointing to the clean pinned Chat checkout, and `COMMUNITY_AUTH_SOURCE_ROOT` to Community. A temporary isolated installation of jsonwebtoken 9.0.3 supplied the shared signer dependency through `NODE_PATH`. Initial source-loader attempts failed on missing dependencies and were corrected. No source repository dependencies were installed. The Realtime source encoder used a stub producer and forbade gateway execution.

Other disposable databases created for this work were `moderation_de4a38f4de6f4393819d0217b385107e_validation` and Chat fixture databases `chat_fixture_de4a38f4de6f4393819d0217b385107e_test`, `chat_fixture_6d819c43742e4fdbb662b2d9a0a14860_test`, and `chat_fixture_708c96c194894987a0652997415b124b_test`. These were confined to the isolated cluster. Earlier migration replay also succeeded. No persistent database was accessed.

## Score and gates

Official M scores remain 55, 45, 55, 32.5, 32.5, 40, 47.5, 50, 32.5, 42.5, 72.5, 40. Overall 545 / 12 = 45.42%, change 0. M1–M7 307.5 / 7 = 43.93%, change 0. The new receiver and source-fixture evidence does not establish full source-owned outboxes, deployed integration, owner approvals or operations. See [track evidence](../integration/priority-5-local.md) for remaining work.

No production data, real enforcement, source repository edits, commits, pushes or deployments occurred. No real source consumer was enabled.
