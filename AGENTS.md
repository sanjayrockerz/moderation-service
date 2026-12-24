# Repository instructions

## Authority and scope

- Treat engineering-handoff decisions M1–M12 as approved architecture.
- Treat contracts in this repository as proposed until reviewed by the relevant owners.
- Mark audit observations `SOURCE-VERIFIED` only. Never present source audit claims as tested runtime or build behavior.
- Phase 1 policy-management work is complete; policy activation remains disabled. Phase 2's only case/evidence scope is authenticated synthetic local workflows. Production product/privacy decisions remain unresolved in `docs/phase-2-readiness.md`; never promote test purposes, lifecycle, role matrix, evidence references, retention, or legal-hold flags to production defaults.
- Phase 3 enforcement coordination is synthetic and local only: no HTTP API, actual domain action, decision engine, production adapter, or external integration. Default authorization denies; the execution gate defaults off and production cannot enable it. Anonymous Chat access is read-only; do not modify its repository or other service repositories.
- Synthetic-only deterministic assessment providers, synthetic appeal foundations, and non-dispatching decision workflows are present and may be tested locally. Do not add production assessment providers/classifiers, production case data flows, source retrieval/adapters, policy activation, real sanctions/enforcement, production appeals, or Chat/Community/Profile/Auth/Messaging/Realtime integrations without their documented approval gates.
- Identity resolution has no production implementation. Keep the application seam default-deny, audit-before-resolution, source-scoped and unexposed until Privacy, Security, Product and Auth/Profile owners approve the purpose and contract.
- Do not use production access, real user data, secrets, paid LLM APIs, custom model training, GPU dependencies, or deployment.

## Architecture rules

- One independently deployable NestJS/TypeScript modular monolith. PostgreSQL via Prisma is the authoritative store.
- Keep policies/decisions separate from domain-owned state and enforcement. Moderation issues authorized operations; owning services apply and acknowledge them.
- Modules communicate through explicit application ports. Domain modules do not import one another's persistence internals. Infrastructure adapters depend inward on application/domain contracts.
- Avoid empty abstractions, shared-table writes, speculative microservices, mandatory Redis/Kafka/inference workers, and universal toxicity scores.
- Redis, Kafka and inference isolation require a documented measured need and an explicit decision.
- Keep evidence purpose-bound and minimal. Do not place evidence bodies in general events or logs.
- Local synthetic case APIs must remain disabled by default, bound to loopback when enabled, token-authenticated with distinct test-only roles, and unavailable in production. Retention and legal-hold gates stay disabled until concrete owner rules are approved.

## Change and verification rules

- Preserve existing work; inspect status and files before editing.
- Keep implementation phases gated. Do not cross a stop condition while its owner decision or acceptance evidence is missing.
- Record exact verification commands and actual results. Do not say tests/builds pass unless run successfully in the target environment.
- Use synthetic or explicitly authorized disposable data for future verification.
- No commits or pushes unless separately requested.
