# MOD0R-04 — Community Moderation Intent and Current Boundaries

**Baseline:** `Community-group-chat` `ec69092dd21f689ccdf0bb3a0958812710de445a`.

## Report lifecycle

Only `POST /communities/:id/report` is exposed for Community reports; it reports the Community entity, not generic user/message content (`apps/community-service/src/communities/community-extensions.controller.ts:30-48,116-142`). Reporter identity comes from authenticated principal; legacy body target/reporter fields are ignored (`community-reports.controller.http.spec.ts:50-71`). Service validates and hashes idempotency, applies priority/throttle, then transactionally stores PENDING report and outbox submission event (`services/community-report.service.ts:71-105,149-191`).

Review-shaped service methods (`findPendingReports`, `reviewReport`, `escalateReport`, `resolveReport`, assign/search/stats) exist (`community-report.service.ts:247-567+`) but source call-site search found no production route callers; controller exposes intake only. `events.module.ts:3-7,22-31` explicitly says intake persists pending report/submission event while review/punishment automation is archived/outside. Classify the methods as registered primitives with no verified user/operator route, not an operational case queue.

Event is privacy-minimized and omits target/body/evidence (`libs/shared-events/src/index.ts:402-414`). No consumer for `COMMUNITY_REPORT_SUBMITTED` was found outside producer/type scope. Atomic outbox enqueue is not delivery or review completion.

## Governance ban decision and enforcement lifecycle

Community's membership ban is a **governance decision**, not platform Trust & Safety account suspension. Member route is permission-guarded and returns 202 pending exact acknowledgements (`membership.controller.ts:227-253`). Active `CommunityBanEnforcementService` is registered (`communities.module.ts:39-45,59-82`). It requires a configured Realtime instance roster (`:463-480`); without it, returns ServiceUnavailable. Ban/unban creates monotonic community-user generation and transactional outbox operation (`community-ban-enforcement.service.ts:394-460`); ban updates membership, revokes admissions, updates counts/follows and records ban (`:56-146`). Unban changes membership to LEFT, requiring readmission (`:168-259`). Community records generation-specific idempotent ack and marks ENFORCED only after Messaging and every configured Realtime instance acknowledge (`:262-344`). No pending-operation reconciler was identified; missing ack may leave PENDING.

Messaging consumes ban enforcement, applies generation under advisory transaction lock, stores its own fence and writes ack to PostgreSQL outbox (`apps/messaging-service/src/messaging/messaging.controller.ts:713-737`; `messaging.service.ts:230-378`). Fence checks cover create/edit/delete/reaction/read paths found (`:867-878,1704-1709,1799-1809,1891-1900,392-394`). Realtime consumer requires Kafka enabled and stable rostered instance identity; applies gateway fence/eviction and acknowledges before offset commit (`apps/realtime-service/src/realtime/ban-enforcement-event.consumer.ts:49-64,76-137`; `realtime.gateway.ts:1906-1952`). These are source-verified contracts, not verified live broker operation.

## Intent and archived artifacts

Current source intentionally separates Community intake/governance from general report review and an external moderation decision owner. The event and `events.module.ts` comments state review/punishment remain outside Community. This supports architectural separation of policy/record from generic moderation decisioning, while still exposing an incomplete handoff because there is no consumer/retrieval path for Community reports.

Archived `BanCompletionSaga`/AutoDecisionExecutor and old decision engine remain in the tree but are not registered in active EventsModule (`events.module.ts:3-7,22-31`); classify LEGACY_UNUSED. Current `CommunityBanEnforcementService` supersedes them for community ban execution.

## Documentation reconciliation

- `docs/DATABASE_AND_MODERATION_READINESS_AUDIT.md:138` predates current report outbox producer; current gap is payload scope/consumer, not lack of outbox.
- `docs/DATABASE_OWNERSHIP_DECISION.md:69` calls old ban saga an additional registered path, contradicted by current EventsModule; `:75-78` correctly describes no moderation client/handoff.
- `docs/ADR_MESSAGE_DOMAIN_OWNERSHIP.md:427-446` says generation/ack ban fence remains unimplemented, while source now registers operational path and per-service fences. It is stale on implementation state; tests/runtime remain unverified.

No archived component was restored, no service integration was added, and no final architecture was selected.
