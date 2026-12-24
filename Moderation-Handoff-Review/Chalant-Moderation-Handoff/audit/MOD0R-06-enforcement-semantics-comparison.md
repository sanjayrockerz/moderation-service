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
