# MOD0R-10 — Cross-Domain Moderation Comparison

**Evidence basis:** Chat `690f13215ffcd4e47632c60551dcf51bf1b09c00`; Community `ec69092dd21f689ccdf0bb3a0958812710de445a`. Profile is supporting identity evidence only. All findings VERIFIED_SOURCE unless tagged UNKNOWN/PLACEHOLDER; no runtime verification.

| Dimension | Anonymous Chat | Normal Chat (DM + group) | Community Messaging |
|---|---|---|---|
| Identity | `AnonUser`/participant/session IDs distinct from account subject; reveal separately permit-gated | canonical account user IDs, conversation memberships, directional blocks | authenticated account + opaque community/channel IDs; canonical writer Messaging |
| Relationship context | matched pair, session and matching attributes | DM peer/block/direct-message preference; group membership/role/mute | channel/community membership/admission and friend/mutual recipient context in diagnostic moderation prototype |
| Conversation lifecycle | ephemeral/match-created sessions, join/leave/end/extend/skip/reveal | persistent direct or group Conversation; membership, history, receipts, edit/delete lifecycle | Community creates community/channel; Messaging owns canonical message; Realtime transports |
| Content | anonymous text message; media send is stub | DM text and image attachment flow; group text/image/file request types and attachments | message text/image/file/system enum, but upload/write acceptance disabled; attachments not active |
| Audience/visibility | paired participant; persisted flagged/block vs transport delivery semantics nuanced | DM counterpart or group members; lifecycle NORMAL filter, per-user delete, everyone-delete, staff redact | channel-authorized audience; soft-delete removes history; outbox to Realtime |
| Detection/classification | pipeline on anon SEND; patterns/profanity; optional external Perspective; fail-open | Normal DM scanner not found; group send invokes anon-derived pipeline+intent+decision before DB write | basic validation on canonical write; friend-aware engine is registered but not called by canonical create/edit/delete path |
| Policy/decision | AutoDecisionEngine uses scan + reports/strikes/ban context; source-specific branches | Chat AdminModeration and group-local actions; group call zeroes strike/report snapshot; DM no automated decision path found | Community local governance decisions; friend-aware rule endpoint is test/prototype, relationship thresholds |
| Reporting | participant/session/message report; evidence and session hold | report targets message/user/conversation, context snapshot, staff queues/actions | report is Community entity only; PENDING persistence/outbox; review helper methods not exposed, no consumer |
| Behavior assessment | match filters, report counts, anon ban progression; scope tied to session/account correlation | rate limits, blocks, group mute/role actions; no complete behavioral risk classifier found for DM | membership/ban/admission and rate controls; no integrated cross-platform behavior case workflow verified |
| Human review | dashboard queue, decisions/escalation exist; process-local fallback/durability questions | staff admin queue/actions, audit/dashboard/retention/compliance registered | dormant report review service methods; no active operator route/consumer found |
| Enforcement | persistence/transport block, session terminate/hold, match ban filters | message redact/delete/restore lifecycle, DM user blocks; group send reject/mute/remove | Community member ban generation with Messaging write fence + Realtime eviction/acks |
| Appeal | reporting AppealService/dashboard appeal duplicates; operational maturity UNKNOWN | no Normal Chat appeal route found | Messaging appeal Redis prototype; does not restore canonical DB content |
| Audit | ModerationLog, scan metadata, report decision records; evidence path population uncertain | ModerationAudit repository/service and group moderation events; service/admin actions | report/outbox, ban operation/ack records; appeal audit volatile Redis |
| Data owner | Chat PostgreSQL/Redis anon-specific entities | Chat PostgreSQL `Conversation`, `Message`, `Report`, blocks/lifecycle | Community owns community/report/membership; Messaging canonical PostgreSQL message and fence; Realtime owns transport state |
| Privacy | pseudonymity, session-scoped evidence and gated reveal | account IDs, message history, peer/group membership, reports; image metadata | community-private report payload; event intentionally omits target/evidence; friend-context recipient lookups in prototype |
| Latency/failure | scan is synchronous pre-write; fail-open on layer/engine error; escalation async | DM persists/outbox without moderation dependency; group scan synchronous pre-write | basic validation synchronous; friend-aware engine includes Community authz request 2s but not canonical path; event enforcement async/ack |

## Cross-domain capability candidates

Potential shared semantics: normalized classification result, deterministic rule interface, policy/version identity, decision/audit identifiers, safe report idempotency, case assignment/decision record, and owner-service enforcement receipt. Shared semantics could help consistency but require explicit contracts and owner-specific adapters.

Domain-specific semantics: anonymous session/pair termination, matching eligibility, account-to-anon correlation and reveal; persistent DM recipient blocks, conversation history/edit/delete, group mute/role behavior; Community membership bans/admission revocation, channel ACL and messaging fence. These must not be represented by one global `ban` or one content lifecycle state.

## Comparative conclusion

The repositories show partial convergence in moderation code and concepts, not a common operational system. Chat group sends directly reuse selected anon providers; Normal DM has independent human-report/admin enforcement but no scan call on the traced write path. Community Messaging enforces basic validation and distributed Community ban fences; its friend-aware engine and appeals are not verified as production write/review workflows. Cross-domain centralization remains a decision, not a finding.

