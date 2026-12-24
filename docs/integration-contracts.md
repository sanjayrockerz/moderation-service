# Integration contracts

**Status:** semantic proposals derived from M1–M12 and the handoff's logical interfaces. No endpoint, event topic, payload schema, adapter ownership or rollout is approved. Review and version exact wire contracts with each domain owner before implementation.

## Common envelope proposal

Every operation should carry a contract version, stable request/operation ID, caller service identity, purpose, UTC creation/deadline timestamps, correlation ID and idempotency key where mutation is possible. Subject references are typed and source-scoped. Reject unauthorized, malformed, expired or incompatible requests explicitly. Do not put evidence bodies or unnecessary private content in general events. Durable acceptance and completed business effect are distinct states.

The current synthetic assessment contract and synthetic context-access seam support only contract version `1.0`. The context seam accepts reference fields only, authorizes before source access, checks revision and returned-reference binding, and emits an access result without copying payloads. It is a local test boundary, not a production source adapter or approval of any source fields.

The M1–M4 test composition now registers the fail-closed synthetic context port in Nest and invokes it in the synthetic decision workflow. The caller identity is passed separately from the body by the local test-only authenticated route. The default application repository binding throws unavailable; the explicitly named in-memory repository is injected only in the test composition. This verifies application composition and synthetic behavior, not PostgreSQL durability or a source-service contract. No Community/Chat/other service adapter is registered.

The M5–M7 local additions use a deterministic test-only assessment provider with explicit provider/rule versions, completeness, uncertainty and source revision provenance. It is injected only by tests; the application default remains unavailable. Synthetic evidence observations carry reference keys and revision/status metadata only. Their `VALIDATED_REFERENCES` result is a technical reference-integrity check, not an approved product sufficiency rule. The authenticated local report-intake route returns typed outcomes and creates `TEST_ONLY` case references; it is not an event consumer. `PENDING` is emitted when a stored retry is not yet due, a lease cannot be claimed, or acknowledgement/retry fencing leaves durable work unresolved; a focused unit test verifies the not-yet-due branch. This does not prove database runtime behavior or an asynchronous source consumer. None of these choices authorizes a real source retrieval, Community consumer, assessment mode or production policy.

### Community report projection (proposal; synthetic test only)

The inspected Community producer currently emits envelope fields `eventId`, `eventType`, `version`, `occurredAt`, `sourceService`, and a payload with `reportId`, `communityId`, `reporterId`, `reason`, and `priority`. The synthetic projection under `test/vertical-slice.spec.ts` maps only event identity/type/version/time and Community report/entity references into Moderation's strict v1 test contract. It drops `reporterId`, reason, priority, and unrecognized payload fields. The source does not provide a source revision or distinct correlation ID in this event, so neither is invented; event ID/report ID form stable source-scoped synthetic references and the event ID is the idempotency identity. This projection is not wired to the actual Community publisher or Moderation durable inbox and has no owner approval. Real consumption remains disabled pending source-owner, Product, Privacy, Security, and Operations approval of exact fields, authentication, delivery/acknowledgement, retention, and rollback contract.

Proposed common outcomes: `accepted`, `duplicate`, `invalid`, `denied`, `unavailable`, `stale`, `applied`, `partial`, `failed`, `superseded`. Exact enums, error details, retryability, deadlines and compatibility policy require joint approval. Retries reuse operation identity; receivers must make effects idempotent. Version changes require compatibility review and contract tests.

## Capability contracts

| Contract | Caller → owner | Required semantics and result |
|---|---|---|
| Assess | Domain → Moderation | Request ID; subject/revision; environment; authorized content/context; purpose/deadline. Return assessment ID, typed findings, uncertainty, provenance, completeness and explicit unavailable/error status. Assessment does not enforce. |
| Submit report | Domain → Moderation | Stable source report reference; typed target; allegation; authorized evidence references; purpose and idempotency key. Return durable accepted/duplicate/invalid plus central reference. |
| Retrieve context/evidence | Moderation → source owner | Case/purpose, subject, requested allowlisted fields, authorization and relevant revision. Return authorized projection or denied/unavailable/stale; source retains custody. |
| Review and decide | Authorized reviewer → Moderation | Case/subject revision, evidence/finding references, policy version or applicable policy selection, rationale and reviewer authority. Return immutable decision or validation error. |
| Apply action | Moderation → domain owner | Decision and operation IDs, action/scope, target revision/generation, expiry, required effects. Return accepted then actual outcome; reject stale/unauthorized scope. |
| Receipt/reconcile | Domain owner → Moderation | Operation ID, actual effect, applied revision/generation, outcome/time and partial effects. Persist receipt; expose unresolved status and reconciliation result. |
| Appeal/correction | User/domain channel → Moderation; then Moderation → owner | Decision ref, grounds and authorized evidence; durable appeal status. Independent outcome may produce new corrective operation; owner reports applied/partial/impossible result. No auto-restoration assumption. |

## Ownership split

Moderation owns platform decisions, central cases/appeals, operation intent and receipt ledger. Chat owns Chat content, sessions, delivery and Chat effects. Community owns Community entity, membership and local governance. Messaging owns canonical Community message writes and mutations. Realtime owns live delivery/eviction. Profile/Auth own identity and account authority; they are not authorization to expose content or apply global sanctions. Receiving-team implementation owns the Moderation service; domain adapters are implemented only by agreement with domain maintainers.

## Integration tracks (planning only)

- **Anonymous Chat:** distinct session-bound assessment, report/evidence handoff, session/matching or message-scoped effects only after authorization. Preserve hold/visibility and persistence semantics; source audit found uncertainties about evidence population and persisted-but-blocked behavior.
- **Normal DM:** independent track; no automated scanner on the traced send path in source audit. Assessment mode, especially proactive private-content assessment, is a privacy/product gate. Preserve pair blocks and transactional delivery.
- **Normal Group Chat:** separate from DM and anonymous. Source audit reports selected anon-derived providers on pre-publication path. Preserve group membership/mute/governance; bind findings to message revision and test domain error posture.
- **Community:** community-entity report handoff only; Community retains report source and governance. Prove outbox consumer/durable acceptance and scoped evidence access. Community ban remains local governance.
- **Messaging:** separate canonical message create/edit/delete assessment and correction track; source audit says diagnostic contextual engine is not canonical write path. Verify message revision and canonical correction contract.
- **Realtime:** separate delivery/eviction effects and receipt track, downstream of owner-approved Messaging/Community state. Verify roster, duplicate/reordered operation behavior and acknowledgement; no independent policy authority.

All tracks require joint source-owner review, privacy approval where relevant, non-enforcing shadow behavior first, explicit failure mode, idempotency/reconciliation, rollback and synthetic acceptance evidence. The supplying ZIP reports source findings only; those behaviors have not been runtime-tested here. Do not modify or connect external repositories as part of this foundation.
# Internal synthetic connector contracts

See [the seven local connector tracks](integration/internal-connector-contracts.md) for versioned envelopes, ownership, failure behavior and approval gates. These proposals have no live consumer or production authorization.


Local shadow proposals bind to stored synthetic decisions and are append-only. Simulated rollout observations retain comparison outcomes and block transfer on failed comparisons. See [Phase 4 acceptance](acceptance/internal-phase-4-local-2026-12-18.md). No connector or dispatcher is enabled.
