# MOD0R-01 — Chat Moderation Internals

**Baseline:** Chat `690f13215ffcd4e47632c60551dcf51bf1b09c00`. All classifications below are VERIFIED_SOURCE, not runtime. Tests are listed, not executed.

## Two Chat domains and shared provider edges

`chat` registers ChatModule and AnonChatModule; `anon-chat` registers only AnonChatModule (`src/app.module.ts:22-36`). ChatModule directly imports/provides selected anon-chat moderation classes (`src/chat-backend/chat.module.ts:9-16,195-201`). This creates shared class code, not shared `AnonChatModule` lifecycle/repositories/controllers. Normal group messages call some of these providers; Normal direct messages do not call them on the traced send path. Anonymous gateway uses its own session-bound pipeline and report services.

## Anonymous Chat scan path

`ModerationPipelineService.scanMessage` runs pattern/profanity and optionally Perspective layers, composes flags, confidence/result metadata and `requiresReview`, and returns message context (`src/modules/anon-chat/moderation/moderation-pipeline.service.ts:172-399`). Failure in a layer returns pass/open with system-error evidence (`:200-210,284-306,323-334`). Perspective is disabled unless explicitly configured and keyed (`perspective-api.service.ts:61-65,87-117`). API quota/error/timeout paths fail open (`moderation-pipeline.service.ts:218-242,284-306`).

`ModerationAction` declares PASS/FLAG/REJECT/REVIEW (`moderation/types.ts:57-62`). Individual pattern matches can assign FLAG, including critical/doxxing patterns (`pattern-matching.service.ts:168-243`); profanity dictionary tracks thresholds/severity (`profanity-dictionary.service.ts:302-348`). But `determineFinalAction()` returns REVIEW for any failed layer and PASS otherwise (`moderation-pipeline.service.ts:604-616`); thus its own final output does not appear to produce FLAG/REJECT. The pipeline emits MESSAGE_FLAGGED only for final FLAG (`:876-914`), a source-level semantic mismatch. UI/metrics treat non-PASS as flagged (`:920-941`). Do not conflate individual layer labels with final pipeline decision.

Gateway calls scan before persistence (`anon-chat.gateway.ts:1780-1809`), constructs automatic decision input and decides (`:1814-1851`), persists content/scan metadata (`:1853-1888`), then returns blocked for HIDE/TEMP_BAN/HARD_BAN (`:1893-1912`). This means blocked transport can coexist with persisted content. Warning/review may continue to delivery; async human escalation is scheduled after successful delivery (`:1951-1963,2013-2023`).

## Persistence, flags and evidence

`MessagePersistenceService.persistMessage` distinguishes committed rooms (DB authoritative then Redis publication) from noncommitted rooms (Redis Streams for messages; flagged message may also go to Postgres; clean and flagged TTLs differ; see `cleanup/message-persistence.service.ts:116-194,209+`). Flags affect retention, but scanner action alone is not the gateway's recipient visibility decision. `FlaggedMessageRepository.storeMessage` has Redis/PG paths (`moderation/flagged-message.repository.ts:78-111`), but source search found its write method used by tests, not active scan path; pipeline's evidence collection methods contain log-only placeholder paths (`moderation-pipeline.service.ts:506-588`). Hence do not claim every scan automatically creates a durable flagged evidence row.

Report creation requires DB confirmation before enforcement (`reporting/report.service.ts:209-259,652-700`). Evidence selects flagged messages and bounded session context (`:499-620`); actual availability depends on population of the flagged repository and must be closed with targeted tests/runtime. Report scoring uses coarse flag-derived priority/severity (`:626-647`), distinct from the automatic risk decision. Report triggers message hold then session termination; hold schema and cleanup behavior are explicit (`prisma/schema.prisma:2527-2534`; `anon-chat-prisma.service.ts:1017-1194`). Decision service can release hold/delete content when resolved without escalation (`moderation/dashboard/decision.service.ts:126-177`). Retention and visibility semantics remain to be validated end-to-end.

## Decision, review and automatic action

`AutoDecisionEngineService` accepts source, actor/target, message/session, scan flags/confidence/severity, report/strike snapshot and policy mode; branching thresholds and synthesized risk are in `reporting/auto-decision-engine.service.ts:263-437`. Message SEND and REPORT_SUBMIT use different branches. For SEND, review/severe signals can trigger HIDE/TEMP_BAN/HARD_BAN/ESCALATE; report path uses report-count/confirmed-report progression. Gateway maps actions to transport response and may apply account/session side effects. Engine exception fallback is ALLOW with audit log (`report.service.ts:801-870`); policy is fail-open.

Dashboard decisions persist when Prisma exists, but process-local map is also used (`moderation/dashboard/decision.service.ts:55-59,100-123`). ReportQueue uses process Maps and optional persisted report reads; failed durable queue writes fall back to memory (`report-queue.service.ts:83-99,111-160`). Multi-instance consistency and operator recovery are not established by registration.

Appeals have a separate reporting `AppealService` with eligibility checks/admin event (`reporting/appeal.service.ts:71-131`) and in-memory fallback (`:53-63`); dashboard appeal service is another implementation. Operational persistence, controller auth and relationship between the two are unresolved. NCMEC/external escalation files exist, but process-memory storage and no external runtime evidence mean integration maturity is UNKNOWN.

## Normal group moderation reuse

Normal `GroupMessageService` uses pipeline + intent scan + AutoDecisionEngine pre-persistence (`src/chat-backend/services/group-message.service.ts:681-810`; call at `:265`). Decision input currently sets zero report counts and not-banned strike snapshot; it does not incorporate accumulated user history in this shown call. REJECT/HIDE/TEMP/HARD actions reject before the message transaction (`:265`, transaction `:277-470`). Group provider init requires dependencies in production (`:76-99`). This is shared provider reuse for group sends, not for DMs.

## Tests and unresolved lifecycle checks

Source tests include `tests/moderation.spec.ts`, `tests/reporting.spec.ts`, gateway/send specs, `group-message-block-integration.spec.ts`, dashboard/report tests and persistence/retention integration specs. None were run. Resolve final action/event mismatch, flagged repo population, committed/noncommitted visibility, block-before-persistence semantics and dual appeal ownership with targeted existing tests and a disposable local runtime.
