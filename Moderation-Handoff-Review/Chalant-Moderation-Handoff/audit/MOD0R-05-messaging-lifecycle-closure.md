# MOD0R-05 — Community Messaging Lifecycle Closure

**Baseline:** `Community-group-chat` `ec69092dd21f689ccdf0bb3a0958812710de445a`. Source-only; no tests/runtime.

## Canonical writer and persistence

Messaging REST is the canonical message write path. Community forwards authenticated user context to Messaging; Messaging `POST /messages` uses CanonicalIdentityGuard, MessageValidationInterceptor and MessageWriteAccessGuard (`apps/messaging-service/src/messaging/messaging.controller.ts:153-205`). Transaction checks community ban fence, quota/admission, parent/quote channel, allocates sequence, inserts message and transactional event outbox (`messaging.service.ts:840-1045`). Outbox processor is registered in AppModule; Realtime consumes message event topic and fans out (`apps/realtime-service/src/realtime/messaging-events.controller.ts:17-45`). Realtime owns delivery, not message persistence.

Message history is channel-authorized, paginated and excludes `isDeleted` records (`messaging.service.ts:1430-1475`). Creation/edit/delete event payloads feed realtime visibility. Mongo is a derived projection; canonical direct Mongo writes are blocked except tests/migration flag (`database/mongodb.service.ts:1217-1229`).

## Validation and moderation engine reachability

Normal `MessageValidationInterceptor` calls `MessageValidationService.validateMessage` (`validation/message-validation.interceptor.ts:13-44`). That path applies body length, banned-pattern/spam, mentions and rate/abuse checks (`message-validation.service.ts:327-440`) and queues suspicious spam signals. It does not invoke the friend-aware rule engine.

`validateMessageWithModeration` calls `ModerationRuleEngine` (`message-validation.service.ts:456-543`), but call-site search found it on diagnostic/test routes only; no canonical create/edit/delete caller. `ModerationController` test endpoint is `NonProductionGuard` protected (`moderation.controller.ts:63-85,117-165`). Main bootstrap logs `moderationIntegrationMode: DISABLED` and `appealImplementationMode: PROTOTYPE` (`messaging-service/src/main.ts:58`). Thus basic validation is on canonical write path; friend-aware contextual moderation is registered but not proven to gate real publishes.

Rule engine uses friendship/mutual/other relationship thresholds and recipient context (`moderation-rule-engine.service.ts:82-107`), synchronously calls Community authz recipients client with HTTPS/signed service JWT and 2-second timeout (`community-authorization/community-moderation-recipients.client.ts:11-49,77-179`), stores result in Redis with 24h TTL while DB audit persistence is commented/future (`moderation-rule-engine.service.ts:590-604`). Exceptions return APPROVED (`:184-201`). MessageValidationService catches engine errors into `isValid:false` with action APPROVED (`:579-610`), an inconsistent visible result pair. The quarantine path can publish mutual recipient identifiers plus moderation result to Kafka (`moderation-rule-engine.service.ts:477-515`); consumer/authorization/production reachability and privacy rationale remain unverified.

## Edit, delete, revisions, attachments

PATCH is membership+author guarded with edit window, writes `MessageRevision` only when `KEEP_REVISIONS=true`, updates canonical row and outboxes updated content (`messaging.controller.ts:235-251`; `messaging.service.ts:1660-1759`). No moderation rule scan is on this path. DELETE is membership+author guarded (authorized moderator roles can bypass window), soft-deletes and empties content/file URLs, transactionally emits deleted event (`controller.ts:253-266`; `service.ts:1761-1841`). No friend-aware rule scan is on this path.

Schema supports MessageAttachment and revisions, but DTO calls attachment write deprecated/disabled (`libs/community-types/src/validated-dtos/message.dto.ts:32-43,121-139,168-197`); startup upload-disabled middleware returns 410. Do not count file upload as active. Revision history is conditional, not guaranteed.

## Appeal prototype lifecycle

`POST /appeals` accepts client-supplied message ID, original content, moderation reason and optional appeal reason; authenticated caller becomes author, but controller does not fetch/check message ownership/state/content (`apps/messaging-service/src/moderation/appeal.controller.ts:45-50,55-128`). Vote uses authenticated user (`:154-221`). Detail route returns content, votes/reasons/audit without visible per-author/voter/moderator scope check (`:250-313`). User/pending list and stats paths return 503 (`:334-500`).

Appeal is stored in expiring Redis state/index, separate audit list and Kafka notification; operations are nontransactional (`appeal.service.ts:125-185,470-481,535-580`). Relationship weights and username fallback are demo maps (`:503-533`). Vote read/check/update is non-atomic, three weighted votes resolve by process logic (`:200-279,313-355`). Expiry runs only during a later vote, no scheduler found (`:211-213,360-380`).

Approve calls `restoreMessage`, whose implementation only appends audit and emits `message.restored`; it does not update canonical DB message visibility (`:598-619`). No restore consumer found in Realtime/Community. Appeal tests use fake Redis and mocked Kafka/Prisma, so do not validate durability or event integration. Current readiness docs call the feature prototype and identify missing persistence/idempotency/trusted decision verification.

## Consequence

Community Messaging has real basic validation, canonical create/edit/delete, access fences and event delivery, but no verified friend-aware moderation gate on canonical write, no active attachment acceptance, conditional edit history, and no functional restoration from appeal. Keep each of those classifications separate.
