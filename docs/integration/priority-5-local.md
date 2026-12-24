# Priority 5 local integration

## Scope and result

Local synthetic receiver and transport receipt boundaries are implemented and tested. This is partial integration work, not a running deployment of the remaining services. The Chat test loads the actual pinned normal report service and repository into a disposable SQL fixture and sends a minimized projection to the running Moderation Nest application. It does not run the Chat server or a source outbox. Anonymous Chat and Community Messaging use synthetic reference fixtures only. Realtime uses its actual acknowledgement encoder with a stub transport and no gateway action. Auth uses the actual shared token signer with an isolated RSA key. No Profile lookup occurs.

## Source review and remaining work

| Track | Source evidence | Local evidence and next dependency |
| --- | --- | --- |
| Anonymous Chat | Chat `src/modules/anon-chat/websocket/anon-chat.gateway.ts` and `src/modules/anon-chat/reporting/report.service.ts` | Synthetic session scope, denial and expiry tested. The existing report path includes participant identities and invokes session termination. Do not reuse it as a side-effect-free producer. Chat owner must approve a separate minimized transactional handoff with opaque session/message references and a report-time revision where available. Existing moderation remains authoritative. |
| Normal DM | Chat `src/chat-backend/services/report.service.ts`, `src/chat-backend/repositories/report.repository.ts` | Actual report service/repository exercised against minimal disposable SQL fixture, including membership denial and replay to one case. No source outbox or report-time revision in this path. The minimized adapter is harness code. Case is recorded with incomplete context and no decision. Chat owner must add an atomic source outbox and authoritative revision/scope binding before reliable integration. No private content or block changes. |
| Normal Group Chat | Same report service/repository; `src/chat-backend/services/group-message.service.ts` | Actual group-report fixture exercised; source-side membership validation remains in Chat. Synthetic receiver rejects cross-group and stale references. Existing group-send moderation providers remain unchanged. Chat owner must supply current group authorization, revision and durable report delivery; group governance remains source-owned. |
| Community Messaging | `apps/messaging-service/src/messaging/messaging.service.ts` | Message persistence exists; no suitable message-report producer was established in the inspected source. Synthetic channel scope and stale/unavailable cases tested. Messaging and Community owners must approve a distinct authenticated report command, scope authorization and transactional outbox. Entity reports cannot substitute for message reports. |
| Realtime | `apps/realtime-service/src/realtime/ban-enforcement-event.consumer.ts` and its app module | Actual acknowledgement serialization exercised with a stub producer and forbidden gateway. Existing acknowledgement is tied to a ban and includes community/user IDs. No real eviction was executed. New synthetic receiver tracks instance-specific transport receipts, never owner completion. Domain owners must define the minimized owner-operation receipt and expected instances before a real transport integration. |
| Auth/Profile | `libs/auth/src/services/service-token-signer.ts` | Shared signer exercised against the Moderation verifier with isolated keys and explicit source/operation grants. Wrong scope, audience, expiry and untrusted claims are denied by the existing identity boundary. No live issuer, key rotation or Profile lookup verified. Profile remains canonical; exceptional resolution is denied. Security and Auth owners must approve workload identity, audience, key lifecycle and grants. |

Chat source pinned at `d56102ea3699fc777728c34210692404b7b71b0f`. Community source pinned at `bc70dbc91aff4996438135690c1727c76354951a`. Relevant Auth source was checked for a clean file at that revision. The Community worktree already contained unrelated modifications and was left untouched. Source observations are not production runtime evidence.

## Shared local boundary

The strict synthetic contract contains `contractVersion`, `syntheticOnly`, `source`, `reportRef`, `scopeRef`, and optional `messageRef` and `revision`. References must match the fixed synthetic catalog. Missing revision or message references can create a case with `INCOMPLETE_CONTEXT` and cannot produce a decision. Unknown fields and mismatched scopes fail closed. No reporter ID, message body, attachments, roster or profile fields are accepted.

`POST /internal/synthetic/source-reports/:source/process` and `/status` require a signed workload token with a source-specific permission. `POST /internal/synthetic/transport/realtime/receipts` additionally binds the principal to the receipt instance. Routes are disabled in production and when the synthetic workflow flag is off. Server-owned grants and token scopes must both authorize the operation. Denials are audited. Reference validation uses only the local fixture catalog, not a source retrieval client.

The PostgreSQL inbox uses source/report identity, a semantic fingerprint, advisory locks, bounded attempts, lease fencing, and append-only events. Case linkage precedes inbox acceptance. Retried requests require source redelivery or reconciliation; there is no autonomous source relay for these tracks. A complete fixture may exercise TEST_ONLY assessment and policy evaluation. No policy activation, enforcement dispatch or external state change is available. Transport receipts are separate from domain action receipts.

## Local integration milestones

| Track | Source inspected | Contract | Authorization | Durable handoff | Paired flow | Retry/recovery |
| --- | --- | --- | --- | --- | --- | --- |
| Anonymous Chat | Yes | Synthetic | Receiver | Receiver only | No | Receiver only |
| Normal DM | Yes | Synthetic | Receiver + source fixture | Receiver only | Actual source methods + fixture projection | Receiver only |
| Normal Group | Yes | Synthetic | Receiver + source fixture | Receiver only | Actual source methods + fixture projection | Receiver only |
| Community Messaging | Yes | Synthetic | Receiver | Receiver only | No | Receiver only |
| Realtime | Yes | Synthetic | Instance-bound receiver | Receipt ledger | Encoder + stub only | Receipt replay/order |
| Auth/Profile | Yes | Scoped workload | Verifier | Not applicable | Signer + verifier | Key rotation unverified |

These milestones describe local engineering evidence. Source-owned outboxes, full paired processes and production approvals remain open. See the [acceptance record](../acceptance/priority-5-local-2026-12-17.md).

## Next actions

1. Chat owner defines a side-effect-free anonymous report outbox and normal report outbox with source-side scope checks, revision semantics, acknowledgement after durable acceptance and retry ownership. Obtain privacy/security and product approval of the exact fields.
2. Messaging and Community owners define a distinct message-report intake with current channel authorization and transactional outbox.
3. Domain owners specify Realtime operation/instance receipt semantics without treating transport delivery as a domain state change.
4. Auth/Security approve workload issuer, audience, permissions and rotation. Profile resolution stays disabled unless a separate need and approval exist.
5. Run full paired source processes with isolated databases, crash/restart and redelivery after source changes are available. Keep real consumption and enforcement disabled until approved.

## Local reconciliation — 2026-12-18

The synthetic inbox binds the submitting workload. Case acceptance and decision recording are separate status fields. The original authorized workload can replay a `NOT_RECORDED` decision. Legacy unbound entries require reconciliation. No autonomous worker or source outbox is provided. See [acceptance](../acceptance/local-handoff-reconciliation-2026-12-18.md).
