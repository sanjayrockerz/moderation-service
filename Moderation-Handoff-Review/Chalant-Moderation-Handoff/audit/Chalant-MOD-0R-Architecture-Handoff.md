# Chalant MOD-0R Architecture Handoff

This document consolidates the specified MOD-0R audit documents verbatim, preserving their source references, tables and verification limitations.

---

<!-- Source document: MOD0R-01-chat-moderation-internals.md -->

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

---

<!-- Source document: MOD0R-02-decision-and-policy-formulation.md -->

# MOD0R-02 — Decision and Policy Formulation

## Classification is not a policy outcome

The source has at least three different result layers:

1. **Pattern/dictionary layer:** category matches, enabled-rule checks, whitelist/false-positive filters and severity labels (`anon-chat/moderation/pattern-matching.service.ts:168-243`; `profanity-dictionary.service.ts:302-348`).
2. **Pipeline result:** aggregated flags, confidence/severity metadata, `requiresReview`, and final action (`moderation-pipeline.service.ts:342-399,604-661`). The action enum includes PASS/FLAG/REJECT/REVIEW, but final action code yields REVIEW or PASS, not FLAG/REJECT. Event emission checks FLAG (`:876-914`), creating an internal inconsistency.
3. **Policy decision:** AutoDecisionEngine takes scan result plus context/strike snapshot and returns action/reason/severity/confidence (`reporting/auto-decision-engine.service.ts:263-437`). Gateway/report service then applies or records actions; the engine's output is not itself enforcement.

## Inputs that are actually visible in source

- Scan input: message ID, session ID, sender ID, content, created time and idempotency key.
- Pipeline: layer outputs/flags and review priority; external Perspective score only when explicitly enabled/configured.
- Auto-decision: source (SEND vs REPORT_SUBMIT), actor/target IDs, session/message IDs, scan, intent scan, escalation signal, report counts/confirmed reports, ban status, progressive action, shadow mode and current time.
- Report priority/severity: coarse rule based on selected critical flags vs any flags vs none (`report.service.ts:626-647`). This is not classifier confidence.
- GroupMessageService's current auto-decision call uses synthetic message ID and hard-coded zero reports, no ban, no progressive action (`chat-backend/services/group-message.service.ts:697-782`).

## Formulation boundaries

No single scalar score or universal threshold is evident in the inspected source; do not invent one. Severity labels, classifier confidence, `requiresReview`, report priority/severity, report counts and progressive-action category are separate inputs. The AutoDecisionEngine contains explicit branch thresholds and risk promotion (`:263-437`); these should be recorded rule-by-rule from code during policy review rather than summarized as an assumed weighted score.

For message send, source indicates automated actions can hide/block or restrict, and escalate to humans. For report submission, report count/progression and flags influence warning/ban/escalation decisions. The report decision executor persists/audits and applies side effects (`report.service.ts:787-980+`). Errors fall back to ALLOW (`:801-870`): a deliberate or accidental fail-open behavior requiring owner policy review.

## Configuration and assumptions

- External Perspective is off by default and unavailable without key; no runtime flag values were read.
- Pipeline layer errors and quota failures are fail-open.
- Normal group moderation supplies a zeroed strike snapshot, so anon report accumulation assumptions do not carry into group sends.
- Normal direct messages do not call these providers in the traced active send path.
- Intent scan input is message content; use and outcome need exact tests/source trace before treating as a classifier.
- Decision output may refer to synthetic scan ID rather than persisted group message ID, complicating audit linkage.

## Evidence and open questions

All statements are VERIFIED_SOURCE against the pinned Chat commit. No scores were calibrated or tested here. Existing tests should establish boundaries without offensive fixtures; none were run. Policy owners must decide false-positive review, outage behavior, severity taxonomy, evidence linkage, moderator thresholds and appeal effects.

---

<!-- Source document: MOD0R-03-moderation-portability-analysis.md -->

# MOD0R-03 — Moderation Portability Analysis

| Component | Current coupling | Evidence for portability | Constraints / required redesign | Preliminary view |
|---|---|---|---|---|
| Profanity dictionary / pattern matcher | Content language, configurable categories/whitelists | Pure-ish text/rule evaluation API can be invoked by group and anon paths | Policy/category lists, language, false positives, product context; confirm config ownership/versioning | Conceptually reusable; direct reuse requires policy abstraction and tests |
| Perspective API adapter | Third-party provider protocol/config/keys | Provider interface is separable from session domain | Privacy consent, content egress, latency/quota/fail-open policy, configuration/security | Adapter pattern candidate; not enabled by default; no runtime status |
| ModerationPipelineService | Message scan input/output; receives IDs/content | Called by anon and Normal group | Imported from anon tree; REVIEW/PASS collapse and flag event mismatch; evidence hooks/metrics coupled to anon infrastructure | Shared code exists, but redesign to domain-neutral assessment contract likely needed |
| IntentSignalsService | Message text and signal taxonomy | Used by group and anon decision paths | Semantics and inputs unclear; group currently zeroes history context | Conceptual reuse only pending contract and calibrated tests |
| AutoDecisionEngineService | strike snapshots, report counts, ban state, sources SEND/REPORT_SUBMIT | Used by anon gateway/report flows and Normal group | BanAction and progressive reports are anon/user policy assumptions; group bypasses accumulated history | Strongly policy/domain coupled; not drop-in portable |
| MessagePersistenceService / flagged repository | Anon Redis/PG stores, session and retention modes | Evidence persistence concept is broadly relevant | Different DM/group canonical persistence, IDs, retention, visibility, encryption and transaction boundaries | Keep owner-local; share evidence metadata contract only after design |
| Anonymous ReportService | `AnonUser`, `AnonSession`, participant IDs, terminate/hold/report progression | Report intake/evidence concepts transferable | Session holds, pair termination, anon identity, matching bans and session cleanup are domain-specific | Retain local workflow; concepts only reusable |
| Queue/dashboard decision service | In-memory maps plus optional Prisma, anon report model | Case queue workflow concept applies across products | Data model, durability, moderator auth, tenancy, SLA, retention; duplicate appeal services | Redesign candidate; don't extract current service as-is |
| Chat MessageLifecycle/ModerationService | canonical Message/Conversation and SQL lifecycle states | Owner-local redaction/audit interfaces are relevant | Chat database and entity lifecycle must remain authoritative | Retain local enforcement; possible future command adapter |

## Anonymous-chat-specific assumptions

The pipeline is called with session and participant identity. Reports and evidence are scoped to short-lived anonymous sessions, pair context, report-triggered holds and session termination. Automatic action may affect matching eligibility, temporary/permanent ban status and rematch behavior. Identity disclosure is separate and gated. These semantics do not map directly to persistent DM conversations, friend/group relationships, channel audiences, message revisions or Community membership bans.

## Shared requirement candidates vs local semantics

Potential shared capability semantics: normalized assessment request/result, policy/version identifier, decision ID, reason/flags, confidence as a distinct datum, human-review indication, idempotency, expiry and owner-service receipt. Domain services still supply authorized context and apply actions to owned entities.

Must remain domain-specific absent new decisions: session termination, matching exclusion, pair blocks, community membership bans, channel membership, direct-message relationship restrictions, group mute, canonical message edits/redaction and recipient visibility. Sharing code is not equivalent to sharing policy or state.

## Non-final posture

Direct provider reuse is already present for selected Chat group sends. For Normal DMs and Community Messaging, direct use is not established. Any extraction/reuse requires API/contract versioning, policy ownership, privacy review, data ownership, fault-mode design, performance budgets and behavioral parity tests. No extraction or integration is authorized or performed.

---

<!-- Source document: MOD0R-04-community-moderation-intent.md -->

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

---

<!-- Source document: MOD0R-06-enforcement-semantics-comparison.md -->

# MOD0R-06 — Enforcement Semantics Comparison

| Domain/action | Decision context | State owner / primitive | Reliability semantics | Scope and caveat |
|---|---|---|---|---|
| Anonymous Chat message | scan + report/strike snapshot + session context | Chat persists message/session, blocks transport, sets evidence hold; session state machine | Scan/decision may fail open; persist-before-block; report DB confirmation precedes some enforcement | Session/message only; flag persistence is not necessarily recipient hide |
| Normal Chat DM | No moderation decision found on send path | Chat transaction stores message/outbox/delivery; block preferences gate sender/recipient | Idempotency + transactional outbox; report/admin moderation separate | User-directed pair block, not moderator restriction. Edits not scanned in traced path |
| Normal Chat group message | scan + intent + AutoDecisionEngine snapshot; source call gives zero accumulated reports | GroupMessageService rejects before message tx on block action | Required providers in production; logs scan errors; decision exceptions fall back to REJECT only if scan explicitly REJECT, otherwise proceeds | Group send-specific; synthetic moderation ID; does not prove durable scan evidence |
| Community member ban | Admin/owner governance decision; roster/generation | Community membership and admissions; generation operation | Transactional outbox, per-consumer exact generation ack; operation ENFORCED after Messaging + all configured Realtime ack | Community-local governance, not account suspension; missing ack can leave pending |
| Messaging write fence | Trusted Community ban event/generation | Messaging stores fence and checks mutation paths | Advisory locking, stale/conflicting generation rejection, transactional ack outbox | Blocks writes in community scope; source-only, full path coverage not exhaustive |
| Realtime ban | Trusted Community event/generation | Realtime Redis fence and room/socket eviction | Instance roster; ack before Kafka offset commit; duplicate/reorder CAS | Live transport revocation, not message persistence |
| User block | User-directed relationship | Profile or Chat directional block + pair restrictions | Profile uses ordered idempotent cross-service safety operation; Chat local block checks | Not a moderator ban; asymmetric block semantics |
| Messaging appeal approval | Prototype appeal vote outcome | Redis audit + event; canonical message row not restored | Non-transactional, expiring, no consumer found | Not reliable restoration or verified moderator decision |

## Generalizable reliability principles

Community's ban flow provides useful primitives: monotonically increasing generation, idempotent consumer state, stale-event rejection, explicit consumer roster, durable outbox acknowledgement and clear `PENDING` vs `ENFORCED` distinction. These are candidate patterns for distributed enforcement operations.

Not universal semantics: generation numbers for content classification, one ban action for block/session/community/account, synchronous moderation decision for every surface, or central ownership of message state. Content verdicts need entity revision/policy binding; session termination needs pair/session semantics; group membership bans need role/admission effects; DM block is user intent. Each owner service must remain authoritative for its own entity and apply only authorized domain actions.

## Unresolved reliability checks

No runtime broker, retries, DLQ, or outage behavior was exercised. Community operation reconciliation for missing ack was not found. Chat process-local queues and report evidence linkage need tests. Messaging appeal events have no verified consumer. Full mutation-path coverage of Messaging fence and Realtime roster topology remains source-review work.

---

<!-- Source document: MOD0R-07-capability-ownership-matrix.md -->

# MOD0R-07 — Capability Ownership Matrix

| Capability | Anonymous Chat | Normal Chat | Community / Messaging | Portability / next status |
|---|---|---|---|---|
| Detection | Anon pipeline scans SEND | DM no scanner found; Group scans | basic validation active; friend-aware engine test route only | Rule interface concept reusable; contextual rules need domain policy |
| Classification | profanity/patterns, optional Perspective | Group reuses selected classes | friend-aware relationship score/prototype | Normalize outputs; don't transfer thresholds or context |
| Policy evaluation | AutoDecisionEngine report/strike/session policy | Group uses engine with zero strike snapshot; DM no automated decision | Community governance ban; prototype Messaging rules | Decision policy owners remain domains until approved |
| Context acquisition | anon session/pair/participant/report | account/conversation/member/block | channel/community/member/friend recipient | Owner service supplies minimum authorized context |
| Report intake | session/user/message | message/user/conversation + snapshot | community entity only | Intake concepts reusable; schemas differ and payload contract incomplete |
| Evidence management | session hold + context/flag evidence, source linkage uncertain | report context snapshot and moderation records | full report in Community DB, event omits it | Owner-local data custody; central retrieval needs privacy contract |
| Human review | dashboard/queue/escalation with volatile fallback | staff queue/actions/audit | no verified active review route; service methods dormant | Shared workflow candidate, not direct reuse of current queues |
| Decision ownership | Chat local auto/human workflow | Chat staff/group governance | Community owns membership ban; messaging friend engine not canonical | Policy and governance separate |
| Enforcement | Chat message/session/match state | Chat message lifecycle, block, group mute | Community membership + Messaging fence + Realtime eviction | Local entity state remains local |
| Acknowledgement | No generic action ack found | no generic moderation ack; community ban is separate | generation/consumer exact ack for ban | Community ban mechanics candidate; content decision receipt needs distinct semantics |
| Appeals | providers exist; maturity uncertain | no active appeal route found | Messaging prototype Redis; no canonical restore | New durable recourse design likely needed; not direct reuse |
| Auditability | ModerationLog and report decisions; queue fallback | audit repository/dashboard/compliance | durable report/ban ops; volatile appeal audit | Shared audit vocabulary candidate; service source of truth local |
| Identity resolution | anon participant/account map; reveal gated | canonical account IDs | account + opaque channel/community IDs | No general cross-service moderator identity contract verified |
| Behavioral signals | report counts, bans, match filters | rate limits, relationship/block/group role | membership/admission and friend-context prototype | Separate scope/time windows/policy; privacy-bound signal contract |

Maturity terms: active source path, registered but uninvoked, diagnostic/test, placeholder, or unknown must remain distinct. This matrix does not approve centralization.


---

<!-- Source document: MOD0R-08-source-closure-and-verification.md -->

# MOD0R-08 — Source Closure and Verification

## Baselines and working trees

| Repo | Expected and current SHA | Branch | Worktree |
|---|---|---|---|
| Chat | `690f13215ffcd4e47632c60551dcf51bf1b09c00` | `work` | clean |
| Community | `ec69092dd21f689ccdf0bb3a0958812710de445a` | `master` | clean |
| Profile | `19dc85cfac9311f8e6d437f444eaf649e2fc7b03` | `work` | clean |

All baselines match the prior audit. No application changes, installs, tests or service starts were performed in this amendment. Added audit files are under `/workspace/MOD-0-audit`, outside repository worktrees.

## Source closure backlog reconciliation

| Prior item | Resolution |
|---|---|
| Chat domain undercovered; anon was not representative | Resolved by separate Normal Chat audit. Direct-message and group paths now differentiated. |
| Chat moderation internals not traced | Resolved at source level for scan/final action/decision/evidence/report/review/persistence flows; remaining questions include exact runtime visibility and evidence population. |
| Chat pipeline scan vs persisted-but-blocked semantics | Source trace confirms gateway persists before automatic HIDE/TEMP/HARD block; whether intentional quarantine or visibility defect is not established. |
| Community event producer vs missing consumer | Confirmed: PENDING report + transactional outbox exists; event omits target/body/evidence; no consumer found. Review helper methods exist but no active route callers found; classified dormant. |
| Community ban source maturity / ADR discrepancy | Current source shows generation and explicit ack path across Community, Messaging, Realtime; documentation claiming unimplemented is stale. Runtime remains unknown; pending ack reconciliation not found. |
| Messaging rule engine path | Confirmed basic validation is active; friend-aware moderation path is not called by canonical create/edit/delete in scoped call-site search and diagnostic endpoint is guarded. |
| Messaging appeal/restore | Resolved as Redis prototype, unscoped detail visibility concern, non-transactional events, no expiry scheduler, and no canonical DB restore/consumer found. |
| Normal Chat surface inventory | Covered by MOD0R-09; residual search should inspect every controller path and role configuration before claiming exhaustive runtime exposure. |
| Cross-domain portability and ownership | Synthesized in MOD0R-03/06/07/10; architecture remains unselected. |
| Runtime setup | Remains blocked/deferred separately; prior failures were npm cache ENOENT under `/home/agent/.npm` and package integrity/corruption warnings. No retry with pinned runtimes was practical in this source-only amendment. |

## Status gates

| Status | Result | Reason |
|---|---|---|
| ANON_CHAT_SOURCE_AUDIT | PASS | Scan, decision, reports, evidence/hold, queues, escalation, appeals and matching restrictions traced to source; open runtime and targeted test questions preserved |
| NORMAL_CHAT_SOURCE_AUDIT | PASS (scoped paths) | Registered DMs, group send, message lifecycle, blocks, reports, staff actions and selected provider reuse traced; no call path inferred from mere registration. This does not claim exhaustive review of every controller's deployed role mapping. |
| COMMUNITY_SOURCE_AUDIT | PASS | Community boundaries and governance/report/ban handoff source paths traced; stale documentation contradictions recorded |
| COMMUNITY_MESSAGING_SOURCE_AUDIT | PASS | Canonical validation/write/edit/delete/outbox, moderation engine reachability, appeals and restoration traced |
| CROSS_DOMAIN_MODERATION_SYNTHESIS | PASS | Comparison and ownership/portability matrices completed at source level; no architecture chosen |
| RUNTIME_VERIFICATION | BLOCKED | Pinned Node/npm installations/build/runtime and integrations not executed |
| DELIVERABLE_COMPLETENESS | PASS | Original 12 documents reconciled, 10 supplements linked; independent source-path review completed (see final review register) |

## Remaining precise blockers/unknowns

1. No live configuration/feature flags/provider credentials or deploy topology were inspected; actual classifier enablement is unknown.
2. No tests or runtime were executed. Source test existence does not establish behavior.
3. Chat flagged evidence repository population versus active persistence path needs targeted tests or local runtime.
4. Exact recipient visibility for anon flagged-but-not-auto-hidden messages and committed-room persistence remains unclear.
5. Operator/admin role mapping and endpoint exposure require deployment/auth config verification.
6. Community pending-ban acknowledgement reconciliation is not evidenced; deployed Kafka/Redis/multi-instance behavior unknown.
7. Complete all-controller route/auth inventory and exhaustive surface search remain a source completeness limit, not a runtime blocker.

## Independent review register

Independent specialists reviewed Normal Chat, Chat moderation internals, Community governance, Messaging lifecycle and cross-domain architecture. A separate MOD-0R reviewer checked the consolidated supplements for evidence/coupling conclusions and reported no material source or ownership disagreement. The reviewer requested that scoped coverage limitations be distinguished from exhaustive controller/auth inventory; this is reflected in the status above and remaining questions.

