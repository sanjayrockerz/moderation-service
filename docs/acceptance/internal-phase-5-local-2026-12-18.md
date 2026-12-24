# Internal Phase 5 local acceptance — 2026-12-18

**COMPLETE for standalone local synthetic acceptance.** The [Phase 4 gate](internal-phase-4-local-2026-12-18.md) passed first. This does not establish integration or production acceptance.

## Reproduction

Prerequisites are Node 24.24.0, npm 12.2.3, PostgreSQL 18.6, installed lockfile dependencies and a uniquely named disposable loopback database owned by the restricted moderation_app role. Set DATABASE_URL to that database and NODE_ENV=test. Never use a shared database. The smoke guard checks the target name and host.

- npm run prisma:generate
- npm run prisma:migrate:deploy
- npm exec -- prisma migrate status
- npm run check
- npm audit --audit-level=high

The fresh database moderation_8d65b3afb2454ed7b349050c3ad2e2a9_validation applied 27 migrations. The upgrade database moderation_40e6f5c3d22748bebba45fae5deb3839_validation applied the first 26 using a temporary copy of migration history, then deployed the 27th using the repository. Status reported up to date.

The full check exited 0. Formatting, lint, typecheck, build and Prisma validation passed. Tests 116/116, DB smoke scripts 12/12. The dependency audit reported zero vulnerabilities. The connected workflow smoke starts the Nest app on loopback, exercises authenticated case/decision/history and restart replay. Other DB smokes cover enforcement, appeals, identity denial, shadow, privacy and retry fencing.

## Resource baseline

One core-engine DB smoke invocation including synthetic provider/context failure cases, concurrent replay, shadow proposal and correction used 5182 ms elapsed, 4156 ms user CPU, 2047 ms system CPU and 177 MiB ending RSS. Node process only, excluding PostgreSQL. This is a single local observation without a performance target.

## Cleanup and limitations

Both named databases were checked for owner and zero active sessions, then dropped. The task-owned PostgreSQL cluster on 127.0.0.1:56325 was stopped after checking its process and data directory. Temporary cluster files and logs remain in the local temporary directory. Docker was unavailable and no containers were changed.

The [readiness scorecard](../integration-readiness.md) is 88.65%, below the 90% gate. Live connectors, production policies, real identity resolution, enforcement, deployment and owner approvals remain deferred. No external repositories were accessed.
