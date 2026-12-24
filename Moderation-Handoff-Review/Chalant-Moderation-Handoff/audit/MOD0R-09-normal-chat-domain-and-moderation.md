# MOD0R-09 — Normal Chat Domain and Moderation

**Baseline:** `chat-backend` `690f13215ffcd4e47632c60551dcf51bf1b09c00`. Source-only; tests/runtime not executed.

## Boundary and registration

Normal Chat and Anonymous Chat are separate product domains in one Nest application/repository. `AppModule` selects either `chat` (Chat, Search, Groups, Media, AnonChat modules) or `anon-chat` (AnonChat only) (`src/app.module.ts:22-36,38-101`). `ChatModule` is a substantial registered module despite its stale `// Stub for missing module` header (`src/chat-backend/chat.module.ts:1`). It imports Prisma, media/crypto, notification, hot-path messaging and registers independent Chat report, block, admin, lifecycle, group, dashboard and compliance components.

There is explicit code-level reuse across the domains: `ChatModule` imports selected classes from `modules/anon-chat/moderation` and `modules/anon-chat/reporting`, then provides them locally (`chat.module.ts:9-16,195-201`). These are `ProfanityDictionaryService`, `PerspectiveApiService`, `PatternMatchingService`, `ModerationPipelineService`, `IntentSignalsService`, and `AutoDecisionEngineService`. This is not registration of `AnonChatModule`, `ReportService`, its websocket gateway, session workflows, review queue, or anonymous persistence. The consuming Normal Chat path must be separately proven.

## Normal Chat workflows

### Direct messages

`ChatController` exposes JWT-guarded `chat` endpoints (`src/chat-backend/controllers/chat.controller.ts:88-89`). DM creation/send validates active conversation membership and shape, enforces bidirectional blocks and recipient direct-message preference, validates idempotency, optionally resolves Community invitation references, then transactionally creates the message/attachments, outbox event and delivery rows (`chat.controller.ts:668-928`). Outbox wake and search indexing occur after transaction. The send path does **not** call `ModerationPipelineService` or `AutoDecisionEngineService` in the inspected path. It is therefore a persisted, asynchronous-delivery workflow without the anon scanner on DM publication.

History checks membership and DM shape/block conditions and cursor-reads messages, filtering to `lifecycleState=NORMAL` (`chat.controller.ts:953-1025`). Separate endpoints handle receipts, read markers, reactions, pins, notification preferences, link preview, forwarding/search/clear-chat and close-friend metadata (`chat.controller.ts:287-589`; `dm-features.controller.ts:58+`). No Chat-owned friend-request or contact approval lifecycle was established; close-friend is relationship metadata, not a request workflow.

### Group messages

`GroupMessageService.sendMessage` enforces group rate limits, role/tier permission and content/attachment shape before calling `enforceAutomatedModeration` (`src/chat-backend/services/group-message.service.ts:115-265`). That method invokes `ModerationPipelineService.scanMessage`, `IntentSignalsService.scan`, then `AutoDecisionEngineService.decide`; actions `HIDE_MESSAGE`, `TEMP_BAN`, or `HARD_BAN` reject the send (`:681-810`). The method constructs a synthetic moderation message ID and a `strikeSnapshot` with zero reports/confirmed reports and a not-banned state; thus the shown group decision is not driven by accumulated report/user history. If providers are missing, only explicit scanner REJECT blocks; module-init throws in production when providers are absent (`:76-99`). Group writes later use a serializable/idempotent transaction, persist message/attachments and outbox (`:277-470`). A failed block means no message transaction, unlike the anonymous-chat post-persist block behavior.

Group admin actions and moderation are a distinct local governance domain: `GroupModerationController` exposes reports/actions/stats/unmute/settings (`controllers/group-moderation.controller.ts:62-209`), backed by `GroupModerationService`. Group mute and membership actions should not be equated with platform account bans.

### Editing, deletion, media and visibility

`MessageLifecycleController` exposes user deletion, delete-for-everyone, restore, edit, edit history and staff redact (`controllers/message-lifecycle.controller.ts:57-355`). Lifecycle service enforces entity state/authorization, writes audit/edit records and changes lifecycle state (`services/message-lifecycle.service.ts:79-370,485-526`). No moderation scan of edited content was found in the inspected edit path; this should be addressed as a source-verified coverage gap, not a claim about downstream policy.

Normal DM image flow obtains an authenticated presigned upload and confirms attachments during transactional send (`chat.controller.ts:114-127,678-685,827-879`; `ChatImageMediaService`). Upload/attachment moderation scanning was not found in the inspected flow. Link previews are fetched through a separate endpoint/service and message metadata enrichment extracts links (`chat.controller.ts:589+,858-862`); no moderation verdict integration was established.

## Reporting, blocks and staff moderation

- User-controlled block endpoints are JWT guarded (`controllers/user-block.controller.ts:35-115`). `UserBlockService` persists/unpersists directional blocks, emits events and checks bidirectional permissions (`services/user-block.service.ts`); this is contact safety, not a staff ban.
- `ReportController` is JWT guarded and accepts report type plus target message/user/conversation, reason and optional text (`controllers/report.controller.ts:27-69`). `ReportService` validates target/participant context, applies rate limit and duplicate-report behavior, captures context snapshot, persists via `ReportRepository` (`services/report.service.ts:38-139`). This report model is canonical account/message/conversation identity, unlike anon reports' participant/session model.
- `AdminModerationController` exposes staff queue/details/assign/dismiss/redact/ban/escalate, ban history/lift (`controllers/admin-moderation.controller.ts:56-286`). `ModerationService` mutates message lifecycle state, resolves report, invalidates search and writes moderation audit (`services/moderation.service.ts`). Admin/dashboard and compliance controllers provide audit/export/retention/alert functions (`admin-dashboard.controller.ts:46-379`). Their exact role/guard configuration should be checked against deployed auth roles before operational readiness is claimed.
- Tests exist for DM security/outbox/images/conversations, lifecycle/search-cache, reports, blocks, admin auth and group moderation/send. They are source test evidence only and were not run.

## Capability classification

| Capability | Normal DM | Group Chat | Anonymous Chat relationship |
|---|---|---|---|
| Message scan/classification | No scanner invocation found on DM create/edit path | Selected anon package scanner and decision engine called pre-persistence | Reuses selected provider classes; not full subsystem reuse |
| Report intake | Yes, local report table/repository with conversation context | Group-local report/action API exists | Separate anon report model tied to anon session/users |
| Automated action | No DM decision path found | Scanner + decision engine can block send; snapshot zeroes accumulated signal | Anon has report-driven actions and matching/session controls |
| Human review | Chat admin queue/actions/audit present | Group governance actions | Anon dashboard/review queue separate |
| Enforcement | DM directional blocks; message lifecycle/staff redaction/ban services | Group mute/removal/role restrictions | Session termination, ban and match exclusions |
| Appeal | No Normal Chat appeal API found in reviewed route/module surface | No independent appeal path established | Appeal providers exist; operational status UNKNOWN |
| External classifier | Provider may be instantiated for group moderation | Optional classifier via shared class, configuration-dependent | Same class also used anon; enablement does not prove invocation in each path |

This establishes that the Normal Chat backend is **not** moderation-unknown across the board: it has reporting, staff workflows, audit and block/enforcement engineering. Its direct-message content-scanning and appeal coverage remain unverified/not found in active paths, while group sends invoke selected anon-derived evaluation components.

## Main residual questions

1. Establish the production role mapping and access controls for all staff endpoints.
2. Verify direct-message edit/media paths and delivery outbox consumers for moderation hooks at the pinned commit.
3. Clarify whether group scanner results persist anywhere when the message is rejected; synthetic scan ID is distinct from eventual persisted message ID.
4. Establish whether Normal Chat ban state is shared with the anonymous matching domain or separate; do not infer a global account restriction.
5. Confirm deployed feature flags/provider keys only in an authorized runtime task.

