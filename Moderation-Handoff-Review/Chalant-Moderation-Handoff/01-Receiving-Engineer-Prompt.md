# CHALANT — MOD-H0: Receiving Engineer Acceptance and Implementation Planning

You are the receiving engineer responsible for implementing Chalant's dedicated Moderation microservice and coordinating future integration with domain owners. The Chat and Community owner has completed architectural discovery and approved decisions M1–M12. They are handing off the domain knowledge and architecture, not undertaking the implementation.

## Objective and authority
Read the complete supplied handoff package before investigating code. Produce a reviewable implementation plan, concrete proposed interface contracts and an acceptance matrix. This first task is MOD-H0: receiving-team acceptance, not code implementation. Do not reopen approved decisions merely based on preference. If material evidence conflicts with an approved decision, document the conflict, options and consequences for owner review.

Authoritative target: Chalant-Moderation-Engineering-Handoff.md. Evidence: audit/MOD0R-01 through MOD0R-10 and initial audit summary. The original MOD-0 files may be supplied separately; record missing evidence rather than invent it.

## Scope and baseline
Primary repositories:
- bigdaddyhara/chat-backend — 690f13215ffcd4e47632c60551dcf51bf1b09c00
- bigdaddyhara/Community-group-chat — ec69092dd21f689ccdf0bb3a0958812710de445a (master, consolidated main ancestry)
Supporting repository:
- bigdaddyhara/user-profile — 19dc85cfac9311f8e6d437f444eaf649e2fc7b03

Verify actual baselines, active application boundaries and repository instructions. Treat Anonymous Chat, Normal DM, Normal Group Chat, Community governance, Community Messaging and Realtime as distinct contexts. Profile supports identity/privacy; Auth, Knowledge and other unaudited integrations remain deferred. Do not claim global account enforcement before the Auth contract is established.

## Binding architectural decisions
M1 centralized platform authority; M2 bounded typed extensions; M3 hierarchical policies; M4 federated context; M5 cost-constrained rules/pretrained CPU-compatible classifiers and human review; M6 evidence-governed decisions; M7 federated report intake and central cases; M8 durable commands/receipts; M9 scoped identity and governed retention; M10 central independent appeals; M11 modular NestJS with PostgreSQL durability, compatible events and optional inference; M12 incremental authority transfer. Preserve owner-local canonical content, authorization, governance, user preferences and enforcement. No mandatory paid LLM/API, custom model training, dedicated GPU or unjustified infrastructure expansion.

## Execution
You may freely use available subagents, choose models and reasoning effort and parallelize independent planning or evidence checks. All inherit the read-only application constraints. The lead must reconcile evidence, ownership and dependencies and independently review the final plan.

1. Accept the handoff: confirm files read, decisions understood, evidence limitations, baseline differences and any genuine blockers.
2. Produce a target module/deployment plan, logical persistence model, durable lifecycle/state transitions and an explicit ownership/RACI matrix. Separate Moderation implementation from domain-owned adapters. Do not assume a repository or adapter already exists.
3. Propose precise versioned interfaces for assessments, report handoff, scoped evidence/context retrieval, review/decisions, authorized enforcement, receipts, reconciliation and corrective appeals. Define fields, types, deadlines, error semantics, idempotency, compatibility and source ownership. Record assumptions and approval dependencies. Do not create application endpoints.
4. Provide separate integration plans for each audited context: authoritative entity and state owner, current source interface, proposed adapter, expected decision scope, required effects/receipts, migration compatibility, rollback and acceptance criteria. Preserve existing user blocks and community governance. Avoid bulk private content replication.
5. Provide a phased delivery backlog with dependencies, priority, responsible team, estimates or estimate assumptions, definition of done and integration milestones. Distinguish initial foundation, report handoff, non-enforcing shadow assessment, domain integration, authority transfer and legacy retirement.
6. Propose a resource-efficient assessment evaluation plan: rule/provider abstraction, licensing and language coverage, CPU/RAM, per-category quality, uncertainty and human review workload. No model selection by unsupported accuracy claims. Use safe synthetic or authorized data; no production user content or external paid API dependence. Explicitly identify cost and capacity assumptions.
7. Reconcile MOD0R-08 runtime backlog. Prior toolchain and dependency failures prevented builds/tests. Distinguish source evidence, planned local verification and measured results. Perform bounded non-destructive readiness checks where available, but do not change application source or install dependencies merely for planning. Specify exact future runtime prerequisites.
8. Create a requirement-to-test matrix for G0–G8 in the engineering specification. Include authorized access, privacy, policy/version consistency, idempotency, restart/recovery, partial enforcement, safe rollback and non-enforcing shadow mode using ordinary defensive contract tests.
9. Identify unresolved product/operational decisions: prohibited conduct taxonomy, contextual policy, private-DM assessment mode, evidence retention, identity correlation, reviewer authority, appeal policy, outage modes, cost/latency/capacity targets. Route these to named roles; do not invent policy or service-level guarantees.

## Deliverables
Create a reviewable MOD-H0 planning package, outside existing application source:
- H0-00-receiving-acceptance.md
- H0-01-target-architecture-and-ownership.md
- H0-02-proposed-contracts.md
- H0-03-domain-integration-and-migration.md
- H0-04-implementation-backlog-and-estimates.md
- H0-05-quality-cost-runtime-verification.md
- H0-06-acceptance-matrix.md
- H0-07-open-decisions-and-blockers.md

For each material claim cite the handoff ADR, evidence document or pinned source; distinguish confirmed facts from proposed refinements. Give each deliverable a status PASS/PARTIAL/BLOCKED and explain residual limits. Verify outputs are accessible and independently review consistency with M1–M12.

## Constraints and stop condition
No application implementation, source modifications, migrations, deployment, commits or pushes in MOD-H0. No access to production infrastructure or user data; no exposure of credentials; no exploit development or offensive testing. This is defensive architecture, integration and implementation planning. Do not alter policy or architecture approval status. Do not mark source-only findings as runtime verified.

Stop with receiving-team acceptance and an implementation plan suitable for owner review. Later implementation belongs to the receiving engineer, and requires separate authorization following approval of the implementation plan and applicable product/privacy decisions.
