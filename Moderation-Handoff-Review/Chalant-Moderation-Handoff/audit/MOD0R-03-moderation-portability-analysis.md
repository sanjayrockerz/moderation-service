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
