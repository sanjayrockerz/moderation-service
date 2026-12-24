# Phase 4 readiness — integration contract and approval gates

**Status: READY FOR OWNER REVIEW; NOT AUTHORIZED FOR INTEGRATION.** Phase 4 here covers contract design only. No adapter, credential, service connection, production access, or external repository change is authorized or performed. Policy activation, production data processing, account-level restrictions, and real enforcement remain disabled.

## Evidence labels

- **APPROVED_ARCHITECTURE:** M1–M12 in the Engineering Handoff remain approved. This fixes ownership direction, not wire contracts, product rules, permissions, or rollout authorization.
- **VERIFIED_SOURCE:** a claim explicitly reported in MOD-0R against the cited audited source SHA. The source package did not run tests or services; a source claim is not proof of deployed/runtime behavior.
- **PROPOSAL:** a contract shape or process suggested for review here. It is not approved and has no active endpoint/topic.
- **UNRESOLVED:** a product, privacy, security, or operational choice needs an identified owner decision.
- **RUNTIME_UNKNOWN:** deployments, flags, route role mapping, event delivery, timing, retries, and observed behavior not verified by the source audit or this task.

## Repository and evidence baseline

- Repository: `C:\Users\motis\Downloads\moderation service`; branch `master`; no commits exist. Existing files are all untracked in Git, so the repository has no commit-based clean baseline. No files were removed or reset.
- Phase 3 local acceptance is recorded in [phase-3-acceptance.md](phase-3-acceptance.md). It verifies only a synthetic local coordination foundation, not any source integration.
- Approved M1–M12 were reviewed in the Engineering Handoff. MOD0R-01–10, the consolidated source-closure report, initial audit summary and index are available under `Moderation-Handoff-Review/Chalant-Moderation-Handoff/audit/`.
- The original twelve MOD-0 reports are not present in the supplied package; the index documents the omission. MOD-0R is source-audited only. Its Chat baselines are `690f13215ffcd4e47632c60551dcf51bf1b09c00`; Community/Messaging/Realtime baseline is `ec69092dd21f689ccdf0bb3a0958812710de445a`. Neither is revalidated here.
- The named _roles/services_ that own the boundaries are identified below. The handoff does not name individual owner people or an approval delegate; those identities must be supplied by the organization.

## Cross-track gates

The following are required before any live integration, regardless of track:

1. The source owner names an accountable approver and approves the exact command, receipt, context, error and rollback contract for that service boundary.
2. Product/Trust & Safety approves the purpose and permitted assessment modes, decision authority, action taxonomy, user notice/recourse, and failure posture. No action or threshold is inferred from the audit.
3. Privacy/Legal and Security approve each field, purpose, identity scope, retention/audit plan, workload authentication, authorization mapping, threat model, and any source-context retrieval. Evidence bodies remain excluded by default.
4. Moderation and source owners approve idempotency, target revisions/generations, ordering, retry/reconciliation, expiry, duplicate and partial-effect semantics.
5. Operations and source owners approve environment separation, shadow/no-side-effect mode, observability, recovery, rollback, and cutover authority.
6. A disposable non-production environment, synthetic fixtures, contract tests, negative authorization tests, failure injection and replay/reconciliation checks pass jointly. Source test existence or source code alone is insufficient.

Each track below is **BLOCKED for implementation** until its listed approvals and evidence gates are complete. These statuses do not reopen M1–M12.

## Track readiness summary

| Track                   | Source owner / canonical state                                                                                                          | Main source-audit observation (VERIFIED_SOURCE, not runtime)                                                                                                         | Readiness                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Anonymous Chat          | Chat backend — Anonymous Chat domain owner; Chat owns anonymous session/message/report and matching/session effects.                    | Session-bound scan/decision/report paths were traced; source reports fail-open branches, persist-before-hide behavior, and uncertain evidence population/visibility. | BLOCKED: purpose, identity, evidence and session-action contracts unresolved.            |
| Normal DM               | Chat backend — Direct Messaging domain owner; Chat owns canonical conversation, message, attachment, report, block and lifecycle state. | Traced DM write uses membership/block/preferences/idempotency and transaction/outbox; no scanner invocation was found on that path.                                  | BLOCKED: whether/when private content may be assessed is unresolved.                     |
| Normal Group Chat       | Chat backend — Groups/Group Messaging domain owner; Chat owns group membership/governance and message lifecycle.                        | Traced group send invokes selected anon-derived scan/intent/decision providers before persistence, with a zeroed report/strike snapshot.                             | BLOCKED: policy/context/action linkage and governance separation unresolved.             |
| Community report intake | Community service — Community report/intake owner; Community owns community entity, report record and intake outbox.                    | Source reports entity-only intake creating PENDING plus outbox; event omits target/body/evidence; no consumer found.                                                 | BLOCKED: consumer, context authorization and report workflow unresolved.                 |
| Community Messaging     | Messaging service — canonical Community message owner; Messaging PostgreSQL owns message content/revisions/write fence.                 | Source reports canonical REST writer and outbox; basic validation is on write path; contextual moderation engine call was not found on canonical create/edit/delete. | BLOCKED: permitted message actions, revisions and content/context boundaries unresolved. |
| Realtime receipts       | Realtime service — transport delivery/eviction owner; Realtime owns instance-local transport state and delivery/eviction effects.       | Source reports generation/instance acknowledgement in the Community ban path; live broker/roster behavior and pending-ack reconciliation are unknown.                | BLOCKED: receipt authority and any Moderation-triggered realtime action are unresolved.  |

## Runtime and global decisions still unresolved

- Actual deployed revisions, topology, feature flags, service identities, role guards, provider configuration and event consumers.
- Whether each audited code path is reachable in deployed configuration; MOD0R explicitly did not run tests or services.
- Exact operational request/receipt schemas, endpoint/topic names, API versions, deadlines, transport and compatibility policy.
- Whether a domain service can expose a scoped source projection to Moderation, and which purpose-bound fields it may return.
- Product policy for proactive vs report-triggered assessment, especially private DMs; content categories, thresholds, notices, sanctions and behavior on service outage.
- Retention/deletion, evidence access, legal holds, identity linkage and audit access/retention. Existing Phase 2 production decisions remain unresolved.
- Authentication issuer/credential lifecycle, authorization roles, source-owner adapter implementation ownership, operational SLO/capacity and recovery objectives.
- Account-level restrictions and Auth/Profile integrations are out of scope until separately audited and approved; no global account action is authorized.

## Authorization decision needed to move forward

No integration track is approved by this readiness document. Owners must decide and approve each track independently using the contract proposal and required evidence matrix in [the contract proposals](integration/phase-4-contract-proposals.md). The exact requested approvals are summarized in [the Phase 4 readiness acceptance record](acceptance/phase-4-readiness-acceptance.md).

## Proposed next-step order after approvals

This is the handoff's dependency-oriented proposal, not an implementation authorization or schedule. Each row is a separate stop/go gate; a blocked track does not authorize a different track.

| Order | Work after the needed approvals                                                                                                                                                                                                                                                        | Gate to proceed                                                                                                                                                                                             |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | Name source approvers and resolve production case/evidence/privacy decisions, action authority, auth, retention, and appeals prerequisites. Record any policy-activation decision while keeping activation disabled. Verify current source baselines in authorized owner environments. | All required product/privacy/security/source-owner decisions for the intended capability are signed; earlier Phase 0–3/appeals release gates are satisfied. Policy activation itself is not performed here. |
| 1     | Finalize and version one source-specific contract; agree adapter ownership and synthetic fixtures.                                                                                                                                                                                     | Source owner and cross-functional approvers accept exact schema, fields, error/retry semantics and rollback.                                                                                                |
| 2     | Community report intake handoff.                                                                                                                                                                                                                                                       | Outbox-to-consumer durable acceptance, duplicate handling, authorized retrieval and reconciliation pass jointly.                                                                                            |
| 3     | Anonymous Chat compatibility and non-enforcing shadow assessment.                                                                                                                                                                                                                      | Existing safety behavior is preserved; parity, visibility, evidence and retention semantics are verified; shadow cannot enforce.                                                                            |
| 4     | Normal Chat integration as two independently gated surfaces: Normal DM and Normal Group Chat.                                                                                                                                                                                          | DM assessment purpose is explicitly approved; group finding/action linkage and local governance boundaries pass parity/security checks.                                                                     |
| 5     | Community Messaging canonical-write actions, then downstream Realtime receipts.                                                                                                                                                                                                        | Messaging revision/correction receipts pass first; Realtime roster/instance receipts and partial-ack reconciliation pass after upstream state is committed.                                                 |
| 6     | Per-capability authority transfer.                                                                                                                                                                                                                                                     | Signed owner matrix, one authoritative writer, drained/reconciled operations, shadow parity and rehearsed rollback; transfer one capability at a time.                                                      |

The proposed ordering follows the handoff migration sequence (central durable contracts first, Community report handoff, Anonymous shadow, Normal Chat, Community Messaging/Realtime, then authority transfer). It does not imply that all six sources must be implemented together or that any source is currently ready.

**Stop condition:** documentation and source-only review are complete. Do not implement or connect any track until its source owner and cross-track approvers issue explicit approval for that track and its exact versioned contract.
