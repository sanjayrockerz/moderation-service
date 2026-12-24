# Phase 4 integration contract proposals

**Status: PROPOSAL ONLY.** These are semantic contracts for owner review. No HTTP routes, topics, field encodings, adapters, credentials or live behaviors are approved by this document. M1–M12 remain approved architecture. MOD-0R observations below are **VERIFIED_SOURCE claims at the cited baseline SHAs only**; they are not claims about deployed/runtime behavior.

## Common proposed contract envelope

Use one domain-specific, versioned command/receipt vocabulary per source. A semantic command would carry only: `contractVersion`, `operationId`/idempotency key, `decisionReference`, `policyVersionReference`, `action` and bounded `scope`, opaque `targetReference`, expected target `revision` or `generation`, expiry/deadline, issue time and correlation reference. The exact field names/encoding are proposals. The source owner must validate the caller, action, scope, current target revision and local authorization before changing source-owned state.

A receipt would distinguish durable `accepted` from observed `applied`, `partial`, `rejected`, `stale`, `failed` or still `unknown`; identify operation, owner, target revision/generation, time, safe reason code and any partial-effect references. `accepted` never means business completion. Moderation records the receipt, but the source service remains canonical for its own effect. No cross-service database writes and no exactly-once transport assumption.

**Proposed common safety semantics:** service-to-service workload identity (mTLS and/or short-lived audience-restricted workload token according to the platform standard), source-local action authorization, least privilege, key rotation, and no end-user bearer token as service authority. Delivery is at-least-once; the owner deduplicates by operation ID within an explicitly agreed scope. Apply only if expected revision/generation matches. Serialize conflicting operations per target; reject stale work without silently retargeting. Duplicate receipts are idempotent; late/out-of-order receipts are recorded but cannot regress state. On timeout, outcome is unknown and must be reconciled before retrying an effect that may have happened. Retry bounds, backoff, expiry and terminal outcomes are per-owner decisions, not set here.

**Proposed data minimization:** send opaque owner-generated references, revision/generation, purpose/case reference, decision/policy references and only owner-approved allowlisted context. Do not send message bodies, attachments, private content snapshots, raw account IDs, anonymous-to-account mappings, full reports, or broad conversation histories by default. If a decision requires context, prefer a separately authorized, scoped source projection returning minimum fields and provenance; never use direct database access. Source owner and Privacy/Security must approve every field and retention/access path first.

**Proposed rollout/rollback:** contract tests and synthetic fixtures first; then shadow evaluation with no commands that mutate domain state; then a per-track, owner-approved canary/authority transfer. Keep one authoritative writer at each step. Roll back by disabling that track's command issuance/consumer, draining or reconciling outstanding operations, preserving audit history and preventing duplicate legacy/new authority. Do not promise restorative rollback for non-reversible effects. Observability should include correlation/operation IDs, accepted/applied/partial/rejected/stale/unknown counts, oldest pending age, retries, receipt lag, authorization denials and reconciliation outcomes; redact content and direct identifiers. SLOs and thresholds require Operations approval.

These common semantics do **not** approve policy activation, assessment mode, actions, sanctions, retention, evidence retrieval, or a production endpoint.

---

## 1. Anonymous Chat

### Ownership and source evidence

- **Source owner:** Chat backend's Anonymous Chat domain owner (repository in handoff: `bigdaddyhara/chat-backend`; audited SHA `690f13215ffcd4e47632c60551dcf51bf1b09c00`). An individual approver is not named in supplied materials.
- **VERIFIED_SOURCE:** Anonymous Chat scan input is session/message/participant-bound; the gateway scan/decision path was traced. The audit reports some layer/engine failure branches fail open; content can be persisted before a hide/temp/hard action affects transport. Evidence repository population and visibility are uncertain; scan final-action/event behavior has a source-level mismatch.
- **Canonical state:** Chat owns anonymous messages, sessions, participant pseudonyms, holds, matching eligibility and session/match effects. Moderation must not own or resolve anonymous identity or write Chat state.
- **RUNTIME_UNKNOWN:** deployed flags/provider availability, actual content visibility after persistence, evidence population, runtime failure posture and deployed auth/role mapping.

### Proposed request and receipt

1. If approved, source may submit a minimal assessment/report event referencing an opaque session/message and source revision, assessment purpose/mode, timestamp and source correlation key. No body or account linkage by default. Moderation may request only an approved scoped projection through a separate owner-authorized retrieval operation.
2. After a central decision is approved for action, a distinct command would reference the decision/policy version, action/scope, target session or message reference and expected source revision/generation. Command creation is separate from source execution.
3. Chat returns accepted separately from applied/partial/rejected/stale/failed/unknown. A receipt must identify which source-owned effect actually changed; session termination, matching exclusion and message visibility are distinct effect types, not a generic ban.

### Security, reliability and rollback proposal

Chat authorizes the workload principal for each purpose and action; session references must be unguessable/scoped and must not permit cross-session enumeration. Use per-operation idempotency and source revisions; order conflicting effects per session/message; duplicate delivery must not repeat termination or matching changes. Timeout means unknown; query/reconcile source operation before retry. Do not retry past source expiry or after session lifecycle makes the target stale. Preserve Chat's source audit trail and return correlation without content. Shadow mode must not hide, terminate, hold, or alter matching. Rollback disables only this adapter and reconciles pending work without silently undoing ended sessions.

### Approvals and acceptance evidence

**Required:** Anonymous Chat owner; Product/Trust & Safety; Privacy/Legal; Security/Identity; Moderation owner; Operations. Decide whether scanning is proactive or report-triggered, eligible session/message fields, session-vs-message action taxonomy, identity/linkage prohibition, hold/visibility/persistence semantics, expiry, outage behavior, notices/recourse, retention and corrective action semantics. Before implementation: test source revision conflicts, duplicate/reordered commands, persisted-but-not-delivered states, evidence availability, role denial, timeouts and reconciliation using synthetic disposable Chat fixtures; verify actual deployed configuration only under a separately authorized runtime task.

**Out of scope:** account bans, identity reveal/correlation, global matching bans, copied message/evidence content, and any change or connection to Anonymous Chat in this task.

---

## 2. Normal DM

### Ownership and source evidence

- **Source owner:** Chat backend's Direct Messaging/conversation domain owner (`bigdaddyhara/chat-backend`, audited SHA above); individual approver not identified.
- **VERIFIED_SOURCE:** traced DM send validates conversation membership, bidirectional blocks, recipient preferences and idempotency, then transactionally writes messages/attachments/outbox/delivery. No moderation scanner invocation was found on the traced send path. Report, staff and message lifecycle APIs exist; deployed role mapping is not established.
- **Canonical state:** Chat owns conversation membership, canonical messages/attachments, delivery rows, DM blocks/preferences, reports and lifecycle/revisions.
- **RUNTIME_UNKNOWN:** deployed route guards/roles, outbox consumers, image/media scanning, edit rescans, feature flags and live delivery behavior.

### Proposed request and receipt

The source may submit a report reference or authorized, purpose-limited assessment reference. **No proactive DM scanning is proposed as a default.** Product/Privacy must explicitly select report-triggered, proactive, or no central assessment, and define any notice/consent and data use before content context can flow. Commands, if approved, target a specific message revision or owner-defined conversation-scoped effect. Receipts distinguish message-state effect from delivery completion; a source may accept a command while existing deliveries remain pending.

### Security, reliability and rollback proposal

Workload identity must be authorized for a specific operation and tenant/conversation scope; do not use recipient JWTs as service credentials. Context requests must validate conversation membership/purpose at source at read time, and return minimum allowlisted fields with revision/provenance. No recipient history, peer IDs, block graphs, attachment bytes or private message bodies cross by default. Use message revision/owner generation to reject edits/deletes races; idempotency keyed by operation and target revision; order conflicting lifecycle commands by target. An outbox retry cannot duplicate a mutation. If delivery state is unknown, reconcile against source message and delivery state; never claim recipients received a moderation result. Rollback disables central commands, drains/reconciles operations and preserves user blocks and owner-local lifecycle.

### Approvals and acceptance evidence

**Required:** DM domain owner; Product/Trust & Safety; Privacy/Legal; Security; Moderation; Operations. Explicitly decide if any private content may be assessed, assessment trigger, allowed purposes/fields, report context, update/delete/revision behavior, recipient notice, actions and source roles. Verify transaction/outbox idempotency and role guards at pinned source, then jointly test authorization denial, block/member changes, duplicate requests, edited/deleted targets, delivery pending, stale revisions, timeout and reconciliation in a disposable environment.

**Out of scope:** reading all DMs, content snapshots, attachment scanning, changing user blocks/preferences, direct DB access, or a global account sanction.

---

## 3. Normal Group Chat

### Ownership and source evidence

- **Source owner:** Chat backend's Groups/Group Messaging domain owner (`bigdaddyhara/chat-backend`, audited SHA above); individual approver not identified.
- **VERIFIED_SOURCE:** traced group send invokes selected Anonymous-Chat-derived pipeline, intent and decision providers before its message transaction. The shown call supplies zero report/confirmed-report counts and a not-banned snapshot; group governance APIs/actions are separate. This demonstrates a source call path, not deployed invocation or policy approval.
- **Canonical state:** Chat owns group message, group membership/role/mute/governance and delivery state. Group-local moderation remains distinct from platform moderation.
- **RUNTIME_UNKNOWN:** provider/flag configuration, full route and role coverage, persisted trace for rejected sends, deployed group membership semantics and existing effect behavior.

### Proposed request and receipt

Propose group message assessment keyed to the actual persisted message ID/revision when available; pre-persistence assessments must use a source request ID linked atomically to the eventual message or explicit rejected-send audit. The existing synthetic scan identifier must not be assumed to be the canonical entity ID. A decision command is separately authorized and may name only a product-approved message-scoped effect. Receipts distinguish rejection-before-write from mutation of an existing message and from group governance changes.

### Security, reliability and rollback proposal

Chat validates caller workload, group scope, current membership and target revision; Moderation receives no membership roster or personal strike history absent an approved field-level contract. Keep local roles, mute/removal and platform decision authority separate. Idempotency binds source request/message/revision; stale/missing message references reject; conflicting actions order by message revision/generation. A send-time timeout must not silently convert unknown into allow/deny; product and source owners must approve synchronous latency and fail-open/closed behavior. Shadow mode records synthetic correlations only and never rejects sends. Rollback routes sends back to the single owner-approved legacy behavior only after shadow comparison and reconciliation; do not dual-apply group actions.

### Approvals and acceptance evidence

**Required:** Chat Groups owner; Product/Trust & Safety; Privacy; Security; Moderation; Operations. Decide platform vs group-governance boundaries, whether group sends are assessed, what report/history context is permitted, pre/post-persistence linkage, synchronous latency/failure behavior, edits/media, notices and actions. Verify baseline send transaction, failure paths, revision binding, auth roles, duplicate/reordered requests, message reject/persist boundary and rollback with synthetic fixtures.

**Out of scope:** global member bans, group membership/mute/role changes, reuse of anon thresholds or report counts, and treating a local group moderation decision as a platform finding.

---

## 4. Community report intake

### Ownership and source evidence

- **Source owner:** Community service's Community entity/report-intake owner (`bigdaddyhara/Community-group-chat`, audited SHA `ec69092dd21f689ccdf0bb3a0958812710de445a`); individual approver not identified.
- **VERIFIED_SOURCE:** source audit reports `POST /communities/:id/report` for Community entities; intake transaction stores a PENDING report and outbox event. The event omits target/body/evidence. Review-shaped helpers have no production route callers found; no consumer for `COMMUNITY_REPORT_SUBMITTED` was found. Outbox production is not consumer delivery or review completion.
- **Canonical state:** Community owns community entity, report/intake record, reporter context, local governance and report outbox.
- **RUNTIME_UNKNOWN:** actual deployed route exposure, outbox delivery, consumer existence in another revision/environment, role configuration and current report schemas at deployment.

### Proposed request and receipt

Community may emit a versioned report-intake notification with report ID, community ID reference, report revision/status, source idempotency key, reporter pseudonym reference only if approved, purpose and correlation. It should not add target/body/evidence to the shared event by default. Moderation acknowledges durable intake separately from case creation/review outcome. A scoped source-projection request for additional context is a separate authorized transaction and may return denied/unavailable/stale. Moderation receipt back to Community, if any, confirms only accepted/rejected handoff—not a governance decision.

### Security, reliability and rollback proposal

Use service identity and Community role authorization; prevent report ID enumeration or cross-community retrieval. Deduplicate by Community report ID plus immutable source revision; updates/new reporter submissions have explicit source sequence/revision. Consumer lag/duplicate delivery must not create duplicate cases; out-of-order old revisions are retained as audit and not allowed to overwrite newer state. Outbox retries with backoff and a reconciliation query must report pending/delivered/failed states without claiming review. If Moderation is unavailable, Community's intake remains canonical and queued; don't discard or block reporting without a product decision. Rollback stops the consumer/notification and drains/replays reports; it does not delete Community reports.

### Approvals and acceptance evidence

**Required:** Community report owner; Product/Trust & Safety; Privacy/Legal; Security; Moderation; Operations. Decide whether reports are eligible for platform cases, report purpose/subject fields, reporter privacy, source projection fields, duplicate/withdrawal/update behavior, case link and retention. Verify actual producer, consumer and outbox topology in an approved non-production environment; test duplicate/reordered delivery, consumer outage/replay, invalid signature, denied retrieval and reconciliation. No consumer was verified by MOD0R.

**Out of scope:** changing Community governance, automatically executing a Community ban, putting report body/evidence/target in a broad event, or treating registered review helpers as an active workflow.

---

## 5. Community Messaging

### Ownership and source evidence

- **Source owner:** Messaging service's canonical message/write-lifecycle owner (`bigdaddyhara/Community-group-chat`, audited SHA above); Community owns community/channel governance and authorization, not canonical message persistence.
- **VERIFIED_SOURCE:** Messaging REST is reported as canonical writer with PostgreSQL transaction/outbox; Realtime consumes message events for delivery. Basic validation is on canonical write; friend-aware moderation is registered but no canonical create/edit/delete caller was found. Edit revisions are conditional; attachment writes were reported disabled in the audited configuration/source path.
- **Canonical state:** Messaging owns canonical message body, revision, deletion state, attachments where enabled, write fence and message outbox. Community owns community/channel and membership/governance.
- **RUNTIME_UNKNOWN:** deployed config, attachment feature status, event consumer lag, actual revision setting, guards and live delivery/fence behavior.

### Proposed request and receipt

Use a Messaging-owned opaque message reference, channel/community reference only where authorized, expected message revision, decision/policy reference, permitted action/scope and operation ID. A response distinguishes accepted from canonical message state committed; a later event receipt may identify the exact applied revision and downstream delivery event reference. Never ask Messaging to interpret a central decision without an approved action map. Mutations must be explicit and owner-specific; this proposal does not decide hide/redact/delete/restore semantics.

### Security, reliability and rollback proposal

Messaging authenticates and authorizes workload commands independently of Community membership checks and user JWTs. A command cannot bypass write access guards, community ban fences, sequence allocation, transactional outbox, or source audit. Context is reference-only by default; message body/revision snapshots are excluded unless Privacy approves exact field/purpose/retention. Idempotency key and expected revision serialize concurrent edits/moderation actions. A stale or already-deleted target produces a reasoned receipt. Reconcile uncertain commit via operation ID and canonical revision before retry; downstream Realtime delivery is not inferred from DB commit. Roll back by disabling the command ingress while preserving canonical history and reconciling queued operations; irreversible deletion requires explicit non-restorative semantics.

### Approvals and acceptance evidence

**Required:** Messaging canonical-write owner; Community owner for channel authorization; Product/Trust & Safety; Privacy/Legal; Security; Moderation; Operations. Decide action taxonomy, who authorizes channel scope, content vs reference retrieval, edit/delete/revision races, attachment eligibility, event payload, user notice and restore/correction. Verify write guard and transactions at pinned/current approved source, migration/revision config, idempotent commands, stale/deleted targets, partial outbox failure, authorization denial, replay and reconciliation with synthetic messages.

**Out of scope:** direct writes to Messaging DB, controlling local Community bans, reading arbitrary message history, attachment/body copying, changing attachment feature flags, or claiming the friend-aware diagnostic engine is active on canonical writes.

---

## 6. Realtime enforcement receipts

### Ownership and source evidence

- **Source owner:** Realtime service's delivery/eviction/instance-state owner (`bigdaddyhara/Community-group-chat`, audited SHA above); Community orchestrates membership ban generation and Messaging owns canonical write fence. Individual approvers are not identified.
- **VERIFIED_SOURCE:** MOD0R-04 reports Community's governance ban path increments a generation, sends operations through outbox, and marks completion after Messaging plus each configured Realtime instance acknowledge. Realtime's source consumer applies gateway fence/eviction and acknowledges before offset commit; source reports Kafka flag and stable instance identity requirements. MOD0R-05 reports Realtime consumes Messaging message events for delivery.
- **Canonical state:** Realtime owns active connection/delivery/eviction state. Community owns membership-ban decision/generation; Messaging owns canonical message/write fence. Realtime receipt does not own or prove those upstream decisions.
- **RUNTIME_UNKNOWN:** Kafka availability/flags, roster correctness, multi-instance completeness, ack delivery, event offset behavior, pending-operation reconciliation and actual eviction timing.

### Proposed request and receipt

Realtime should not receive a direct Moderation command for an arbitrary account/session effect. If later approved, the domain owner that owns the policy/action (Community or Chat) would issue a scoped operation after canonical state is committed; Realtime receives only the owner operation ID, entity reference, generation, affected local effect, roster/instance epoch and expiry. Realtime receipt identifies instance, operation/generation, applied/rejected/stale/failed outcome, safe reason, effect time and replay-safe receipt ID. It confirms only transport eviction/delivery effect, not canonical membership state or global enforcement completion. All required instances/owners aggregate completion explicitly.

### Security, reliability and rollback proposal

Authenticate each producer as a service identity; Realtime validates the authorized upstream domain and operation signature/scope, not caller-supplied user identity. Use monotonic generation and stable instance/roster epoch; dedupe per operation + instance + generation. Old generations are rejected; duplicate ack is idempotent; reordered messages cannot remove a newer fence. Retry per instance and reconcile against roster and local operation receipts; missing ack remains pending/unknown, not success. Expose per-instance lag, duplicate/stale/reject counts and pending age without content. Roll back by stopping new operations, preserving current fences until the owner explicitly resolves them, and reconciling every instance; do not auto-unfence or restore membership.

### Approvals and acceptance evidence

**Required:** Realtime owner; source domain action owner (Community or Chat); Security; Product/Trust & Safety; Privacy; Moderation; Operations. Decide if and which transport action may follow which committed owner state, roster completeness rule, expiry/fence semantics, receipt authority, action aggregation, availability/degraded mode and corrective action. Verify Kafka configuration, stable instance identity, replay/offset ordering, missing-instance behavior, duplicate/reordered generation, process restart, partial acknowledgements, reconciliation and rollback in a disposable multi-instance environment. Runtime verification is specifically absent from MOD0R.

**Out of scope:** Realtime policy decisions, direct Moderation-to-Realtime user bans, treating transport eviction as account sanction or membership change, and any claim that one ack proves all instances applied.

---

## Audit trail expected before implementation

For each track, retain the source SHA and owner approval; contract version and field-level data approval; service-principal/action mapping; test matrix/results; migration/change ownership; shadow comparison and rollback decision; and operation/receipt correlation model. Runtime evidence must include deployment/config identifiers, synthetic request and receipt IDs, duplicate/stale/timeout/replay/reconciliation results, authorization-denial proof, logs/metrics redaction review, and an independent owner sign-off. Do not store body/attachment fixtures or production user data in these records.

## Priority 5 local integration — 2026-12-17

[Local track evidence](priority-5-local.md) defines synthetic-only source-specific contracts and authorization. Source-owned outboxes, approved fields and live receipt semantics remain unresolved. No production consumer or enforcement is enabled.
