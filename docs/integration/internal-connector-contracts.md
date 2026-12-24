# Internal synthetic connector contracts

These are proposed local contracts. They do not authorize live source access, policy activation, identity resolution or enforcement. The registered `SyntheticConnectorService` is an internal Nest provider without a new HTTP route. It is disabled unless `SYNTHETIC_WORKFLOW_ENABLED` is true outside production. Existing guarded local routes retain their own boundaries.

## Envelope and behavior

The strict 1.0 request includes `contractVersion`, `syntheticOnly: true`, `requestRef` and a discriminated `track`. The track carries only the fields below. Unknown versions, extra fields, mismatched sources and malformed references fail validation. An invalid envelope returns null internally without dispatch. The strict response contains version, synthetic marker, request reference, status and an optional case key. It contains no source payload.

The request reference correlates a call. Report idempotency uses source plus report reference, with semantic fingerprint conflict detection in the durable inbox. Community uses its event/report binding. Receipts use operation, generation and instance. Retry with the same source reference after an unavailable response, since a write may already have committed. Existing inbox leases, bounded retries and status lookups provide reconciliation. No exactly-once delivery is promised. A future live contract must agree deadlines, retry ownership and terminal handling with the source owner. The local facade has no network timeout or automatic transport retry.

Workload credentials are verified against the configured local issuer, audience and server-owned grants before handler access. Access outcomes are audited before dispatch; audit failure returns unavailable. Realtime also binds the authenticated instance to the receipt. The workload check recognizes an existing local grant only and grants no profile access. No live credentials or identity lookup are used.

| Track | Strict payload and ownership | Failure, revision and future approval |
| --- | --- | --- |
| Anonymous Chat | Report reference, anonymous session scope, optional message reference and revision. Chat owns session state, visibility and identity mappings. | Expired synthetic sessions are stale; cross-session access is denied. Chat, Product, Privacy and Security must approve report purpose, fields and session access. No identity mapping or session termination. |
| Normal DM | Report reference, conversation scope, optional message reference and revision. Chat owns membership, messages and blocks. | A stale revision or deleted fixture is rejected; missing revision or message yields incomplete context and no decision. Chat, Product and Privacy must approve report-only access and revision semantics. No proactive scanning or block changes. |
| Normal Group Chat | Report reference, group scope, optional message reference and revision. Chat owns group governance and message lifecycle. | Cross-group scope is denied; stale or unavailable fixtures fail closed. Chat group owners and Product must approve membership checks and platform versus group authority. No role, mute or membership changes. |
| Community | Event reference, report reference, Community entity reference, event type, schema version and occurrence time. Community owns the report and entity. | No entity revision is supplied by this contract. Link the case without inventing a revision or issuing a revision-bound decision. Community, Product, Privacy, Security and Operations must approve the projection and acknowledgement boundary. |
| Community Messaging | Report reference, channel scope, optional message reference and revision. Messaging owns messages; Community owns governance. | Reject mismatched channel and stale revisions. Messaging and Community owners, Privacy and Security must approve cross-owner scope and reporting. No message mutation. |
| Realtime | Operation reference, generation, instance reference and delivery outcome. Realtime owns transport state only. | Duplicate receipts are harmless; old generations are stale; missing instances remain pending/partial in the receipt ledger. Domain owners and Realtime must approve operation and receipt authority. Transport cannot confirm a domain state change. |
| Auth/Profile | `CHECK_WORKLOAD` only. Auth owns workload credentials; Profile owns profile data. | Recognize a configured local workload or deny. No profile lookup, identity correlation or resolution. Auth, Security and Privacy must approve issuer, audience, grants, rotation and any separately justified identity purpose. |

All report payloads exclude reporter identity, message bodies, attachments, evidence bodies, membership lists and profile fields. No live adapters or source consumers are registered. The local case and reference roles are synthetic mechanics. Retention, deletion, legal hold, reviewer eligibility and evidence sufficiency remain disabled or unresolved.

## Verification

`npm test` covers schema rejection and disabled/audit-failure gates. With a freshly migrated disposable database and the documented `DATABASE_URL`, `npm run test:db` runs `scripts/case-connectors-db-smoke.ts` through the registered Nest providers. It checks source grants, duplicates, conflicts, missing revisions, receipt ordering and evidence-access audit/redaction. It exercises local fixtures, not paired service runtimes.
