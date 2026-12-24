# Chalant — Moderation Engineering Handoff
**Version:** 1.0 | **Date:** 2026-12-10  
**Status:** Architecture direction approved (M1–M12); implementation, detailed product policy and runtime acceptance not approved or verified.  
**Audience:** Receiving Moderation engineer, Chat and Community domain owners, product and Trust & Safety reviewers.

## 1. Executive mandate

Build a dedicated platform-level Moderation authority for Chalant, designed for future service integrations but initially specified for Anonymous Chat, Normal DM, Normal Group Chat and the Community ecosystem (Community, Messaging, Realtime). User Profile is a supporting identity/privacy dependency; Auth, Knowledge and other services require their own audits before detailed integration.

This handoff transfers architecture and integration knowledge, not application code. The receiving team owns implementation, technical validation, estimates and operational readiness. The Chat/Community owner supplies domain knowledge and approves changes at those boundaries. No application changes are made by this document.

**Target:** one authoritative platform moderation decision owner, domain-owned state and enforcement, context-sensitive policy, federated evidence, durable review and recourse. Avoid a universal toxicity score, perpetual dual authority, a cross-service data warehouse or mandatory paid AI.

### Evidence baseline and limitations

| Repository | Audited commit | Scope |
|---|---|---|
| bigdaddyhara/chat-backend | 690f13215ffcd4e47632c60551dcf51bf1b09c00 | Anonymous, DM, group and relevant shared modules |
| bigdaddyhara/Community-group-chat | ec69092dd21f689ccdf0bb3a0958812710de445a | Community master includes merged main; Community, Messaging, Realtime, Channel shell |
| bigdaddyhara/user-profile | 19dc85cfac9311f8e6d437f444eaf649e2fc7b03 | Supporting identity and privacy |

MOD-0R reports source-level PASS for traced paths; Normal Chat coverage is scoped, not exhaustive for controller/role mappings. Runtime verification is BLOCKED: pinned toolchains and prior dependency-install failures prevented builds, tests and service execution. Audit claims are not independently reproduced in this handoff. Revalidate baselines before migration. Source closure is sufficient for architecture discussion, not release readiness.

## 2. Approved architectural decision records

Each entry records the approved direction, rationale and consequences. Detailed protocol, policy and schema examples later in this document are proposed specification refinements, not additional owner decisions.

| ADR | Approved direction | Rationale and consequence |
|---|---|---|
| M1-B | Centralized platform moderation authority | One authoritative policy/verdict/case/appeal owner. Domain services retain content, sessions, relationships, membership, authorization and execution. Local governance and user controls are distinct. |
| M2-C3 | Bounded typed extensibility | Content, interaction, behaviour, individual actor and collective entity; typed domain extensions, detailed contracts limited to audited services. |
| M3-C | Hierarchical composable policies | L0 mandatory platform rules; L1 centrally governed context rules; L2 bounded domain governance. Lower levels cannot weaken mandatory platform requirements. |
| M4-C | Federated, purpose-bound context | Minimum authorized context, push and scoped pull; Moderation owns its safety history, not all external content. |
| M5-C Lite | Resource-efficient hybrid intelligence | Deterministic rules, appropriate pretrained CPU-compatible classifiers, contextual/behavioural logic, human review. No mandatory paid AI, custom training or GPU. |
| M6-C | Evidence-governed decisions | Policy, assessment, authorized context, confirmed history, evidence sufficiency and proportionality; no arbitrary universal score. |
| M7-C | Federated intake, centralized cases | Existing user-facing intake retained; reliable handoff to platform cases; evidence provenance and governed retention. |
| M8-C | Durable command and acknowledgement | Track requests separately from confirmed application; owner-local state changes, retry and reconciliation. |
| M9-C | Scoped pseudonymous identity | Controlled resolution and cross-service correlation; purpose-bound retention, no unrestricted private content collection. |
| M10-C | Centralized appeal, independent review | Preserve history; corrective enforcement is owner-specific and acknowledged, not guaranteed restoration. |
| M11-C | Modular NestJS architecture | PostgreSQL durability, Prisma direction, REST and compatible events, optional isolated CPU inference worker. No mandatory new broker/vector DB/Kubernetes. |
| M12-C | Incremental authority transfer | Shadow evaluation without enforcement, domain-by-domain verified handoff, rollback and retirement of superseded local authority. |

Alternatives rejected as targets: intelligence-only service, independent permanent local moderation authorities, content-only domain, identical policies across all environments, centralized bulk context replication, paid-model-only inference, universal numerical thresholds, all-local case management, unacknowledged fire-and-forget actions, unrestricted identity resolution, automatic appeal restoration, unnecessary deployment proliferation, big-bang replacement. These are not prohibitions on legitimate domain-local controls or temporary migration compatibility.

## 3. Boundaries and logical architecture

```mermaid
flowchart TD
    A["Chat / Community"] --> B["Moderation API and intake"]
    B --> C["Assessment and policy"]
    B --> D["Cases and review"]
    C --> E["Authoritative decisions"]
    D --> E
    D --> F["Appeals"]
    F --> E
    E --> G["Enforcement coordinator"]
    G --> H["Domain-owned adapters"]
    H --> I["Receipts and reconciliation"]
    I --> G
    E --> J[("Moderation PostgreSQL")]
    D --> J
    G --> J
```

These are modules, not required separate deployments. A single independently deployable NestJS service and durable worker processes are sufficient as an initial design target. Optional inference isolation is conditional on measured demand.

| Responsibility | Moderation | Domain owner |
|---|---|---|
| Platform policy and final verdict | Authoritative | Supplies authorized domain context |
| Domain entity lifecycle | References only | Authoritative, including persistence and visibility |
| Local governance | Does not absorb ordinary administration | Community / groups |
| User block/mute/preference | Not automatically a violation | Existing domain/user owner |
| Report submission | Receives platform intake | Validates source report and records reliable handoff |
| Case / appeal | Authoritative platform record | Supplies scoped evidence and corrective actions |
| Enforcement | Issues and tracks authorized operation | Authenticates, validates, applies, acknowledges |
| Identity | Scoped reference; controlled correlation | Auth/Profile/Chat identity authorities |

## 4. Integration surface matrix

Source facts are distinguished from target requirements. No feature is operationally certified.

| Surface | Existing source finding | Target integration |
|---|---|---|
| Anonymous text | Local scan and decision flow | Governed central assessments; owner controls persistence and delivery |
| Anonymous reports | Session report/evidence hold and local review | Reliable central case intake; preserve session evidence semantics |
| Anonymous sessions/matching | Domain-local safety primitives | Scoped session/eligibility actions; no implicit global ban |
| Normal DM text | No automated scanner invocation found on traced send | Policy-governed assessment mode; preserve transactional delivery and blocks |
| Normal DM reports | Existing local reports and staff workflows | Central platform review and decisions through adapter |
| Normal DM images/links | Supported flows; scanning not established | Supported modality assessment contract, activation conditional on policy and validation |
| Normal group text | Selected anon-derived providers invoked pre-publication | Central assessment interface, group context, local governance retained |
| Chat message edits/deletion | Lifecycle controls present | Bind decisions to revisions and reconcile visibility; assess edits per policy |
| Community entity metadata/reports | Community-specific report, durable outbox | Central collective-entity case intake with scoped evidence retrieval |
| Community membership | Generation-based local governance enforcement | Preserve local governance; platform actions require authorized scope |
| Community Messaging | Canonical writer and basic validation; diagnostic contextual engine not canonical | Approved assessment and content lifecycle adapter |
| Realtime | Delivery and restriction effects | Domain-owned delivery/eviction effects and receipts |
| Community/channel attachments | Active upload acceptance not established; disabled flow reported | Deferred until supported |
| Anonymous media | Stub | Deferred |
| User Profile | Identity mapping, blocks and controlled disclosure | Supporting context only |
| Auth account-wide restrictions | Not audited | Deferred; no claim of enforceability |
| Knowledge and future services | Not audited | Extension contracts after audit |

Source anchors: MOD0R-01/02/03/04/05/06/07/08/09/10. No automatic scan of private DMs is approved by this scope matrix. Proactive, report-triggered and other assessment modes require explicit product/privacy policy.

## 5. Domain model and invariants

Proposed logical records (not final SQL or Prisma schema):

| Record | Meaning and essential attributes |
|---|---|
| SubjectRef | Source service, typed subject kind, scoped identifier, authoritative revision where relevant |
| ContextSnapshot | Purpose, source, version/time, authorization reference, completeness and permitted fields |
| Assessment | Subject/revision, category findings, confidence or uncertainty, model/rule version, provenance and completeness |
| PolicyVersion | Immutable identity, applicability, rule references, activation and supersession |
| SourceReportRef | Unique source report identity, allegation, handoff status, source evidence references |
| Case | Subject(s), related reports/signals, assigned reviewer, status, findings |
| EvidenceRef | Source, purpose, provenance, permitted access, retention and optional authorized snapshot |
| Finding | Conclusion and supporting/contradictory evidence, review status |
| Decision | Unique identity, applicable policy, subject/revision, outcome, justification, scope, expiry, review requirement |
| EnforcementOperation | Decision, authorized action, owner, target revision/generation, idempotency, required effects, lifecycle |
| EnforcementReceipt | Operation, owner, observed outcome and applied version, recorded time |
| Appeal | Original decision, eligibility, independent review and outcome |
| AuditRecord | Actor/service, action, reference, time and reason; minimal sensitive data |

Invariants: reports are allegations; assessment confidence is not severity; a policy finding is not enforcement; an unknown history is not zero incidents; revisions and policy versions must be attributable; a reversal does not erase the original decision; an unconfirmed operation is not applied. No generalized ban or universal message lifecycle across domains.

## 6. Functional requirements and policy architecture

| Family | Mandatory specification |
|---|---|
| POL-01–10 | Versioned policies, applicability, precedence, governance separation, audit, historical interpretation, activation/rollback, rationale and recourse |
| CTX-01–12 | Source attribution, purpose limitation, incomplete context, identity protection, freshness, allegations vs findings, retention, bounded retrieval and typed contracts |
| INT-01–07 | Provider-neutral rules/classification, measurable quality, model/rule version, uncertainty, conflict representation, CPU cost targets and human review |
| DEC-01–08 | Evidence sufficiency, explicit severity and confidence, proportional scope, deterministic policy evaluation, review, subject/version binding, authority and preserved history |
| CASE-01–10 | Durable intake, deduplication, association, governed evidence, durable queue, reviewer audit, reporting safeguards, enforcement linkage and separate appeal lifecycle |
| ENF-01–12 | Domain ownership, authenticated origin, durable operation, idempotency, staleness, receipts, retry/reconciliation, partial failure, corrective actions, expiry, no cross-service writes, lifecycle separation |
| PRIV-01–10 | Scoped identity, controlled resolution, minimization, role-based evidence access, access audit, retention/deletion coordination, anonymity, separation of disclosure contracts and authorized correlation |
| APL-01–10 | Durable record, eligibility, independent review, historical preservation, revision-aware correction, reversibility, acknowledgement, private notice, audit, irreversible effects |
| SYS-01–12 | Modular deployment, versioned interfaces, durable PostgreSQL, transactional outbox, consistency, outage policy, observability, authenticated service communication, efficient inference, measurable quality and scalability |

Policy layers: L0 mandatory platform safety; L1 contextual platform policy; L2 owner-local governance. A local rule cannot authorize a platform-prohibited action; local restrictions do not imply a platform finding. User preferences are orthogonal. Define conflicts and test decision tables before activation. Category definitions, contextual differences, sanction schedules and appeal deadlines remain owner/product decisions.

Conceptual decision D = f(P, A, C, H, E), where P is policy, A assessment, C authorized context, H confirmed history, E evidence sufficiency. This is a logical mapping, not a calibrated model. Represent no violation established, insufficient evidence, review required, or authorized outcome separately. Never equate a classifier label or report count with a proven violation. Serious sanctions require appropriate review and authority. Exact action matrix needs product sign-off.

## 7. Intelligence and context requirements

Choose deterministic rules for explicit conditions, suitable pretrained classifiers for semantic categories, structured contextual logic for relevant interaction information, authorized confirmed history for recurrence, and human review for uncertain or consequential cases. Do not mandate every engine for every request. Do not train a foundation model or require paid inference. Reuse existing Chat components only after checking licensing, policy coupling, language coverage and tests.

T0: minimal content/environment; T1: bounded interaction context; T2: authorized safety history; T3: case-specific evidence. These are access classes, not an automatic retrieval pipeline. Sources may push permitted context with requests; Moderation may pull additional context under explicit authorization; it may read its own confirmed decision records. Missing/stale context is represented explicitly. No unrestricted central ingestion.

Benchmark on representative authorized or synthetic data: per-category precision/recall, uncertainty/abstention, calibration where relevant, English/Tamil/Tanglish and unsupported-language handling, false-positive disparities and reviewer workload. Measure p50/p95/p99 latency, throughput, CPU/RAM, storage growth and cost per workload. Acceptance thresholds require workload estimates and product-approved harm/quality goals; do not fabricate them. Third-party content processing requires separate privacy and commercial approval.

## 8. Interface specifications (logical, proposed)

These capability contracts are the minimum semantic specification for the receiving team. They do not assert existing endpoints or mandates on route names, brokers, transport schemas or implementation.

| Interface | Caller → owner | Request semantics | Response/effect |
|---|---|---|---|
| Assess | Domain → Moderation | request ID, subject/revision, environment, authorized content/context, purpose/deadline | assessment ID, findings, provenance, uncertainty, completeness; applicable decision if requested and authorized |
| Submit platform report | Domain → Moderation | stable source report ref, target type/ref, allegation summary as authorized, evidence reference | durable accepted/duplicate/invalid status and central reference |
| Retrieve scoped context | Moderation → source owner | subject, case/purpose, requested permitted fields, authorization, relevant version | authorized projection or unavailable/denied/stale status |
| Review/decide | Authorized reviewer → Moderation | case and revision, findings, policy reference, action justification | immutable decision or validation outcome |
| Apply action | Moderation → owner | decision and operation ref, authorized action/scope, target revision/generation, expiry | accepted/applied/rejected/stale/failed; receipt identifies actual outcome |
| Receive receipt | Owner → Moderation | operation ref, effect, applied version, time and outcome | durable receipt and reconciliation status |
| Submit appeal | Domain/user channel → Moderation | decision reference, grounds, authorized evidence | durable appeal reference and eligibility outcome |
| Correct action | Moderation → owner | new decision, previous operation, authorized correction and current target version | corrective receipt or explicit non-reversible/conflict outcome |

All contracts must specify field typing, ownership, version compatibility, service authorization, idempotency, deadlines, error semantics, replay/retry handling, data minimization and observability. Preserve UTC timestamps and correlation IDs. Exact wire schemas and reference payloads must be reviewed jointly by domain owners before integration. Keep evidence bodies out of general event streams. Distinguish durable acceptance from business completion.

Communication: REST is the proposed synchronous substrate; durable outboxes and existing compatible event systems for report and action delivery. Community Kafka/EventBus may be used after verification. No assumption that Chat already has a compatible broker contract. PostgreSQL is authoritative; Redis optional for ephemeral cache, not sole durable case/appeal/decision storage. No shared-table writes across logical owners.

## 9. Lifecycle and consistency

```mermaid
stateDiagram-v2
    [*] --> Received
    Received --> Triaged
    Triaged --> UnderReview
    Triaged --> ClosedNoFinding
    UnderReview --> Decided
    UnderReview --> ClosedNoFinding
    Decided --> EnforcementPending: action required
    Decided --> Resolved: no action required
    EnforcementPending --> Resolved: outcome reconciled
    ClosedNoFinding --> [*]
    Resolved --> [*]
```

Case resolution must retain decision and actual enforcement status; unresolved action failure must be visible, not silently closed as successful. Appeal lifecycle separate: submitted → eligibility → independent review → upheld/reversed/modified/remanded/ineligible/withdrawn → correction if appropriate → communicated. If correction is impossible, record the limitation; session recreation or automatic community readmission is not guaranteed.

Enforcement lifecycle: pending → in progress → applied, partially applied, failed, stale or superseded. Retry/reconciliation can advance a pending or recoverable operation after fresh validation. Required effects must be explicit; success requires all required receipts. Duplicate delivery must not duplicate effects. Community generations inform scoped restriction actions; content verdicts instead require revision binding. No claim of exactly-once delivery: target effectively-once domain effects using durable state and idempotency.

## 10. Failure, privacy and operational requirements

| Failure | Required treatment |
|---|---|
| Assessment service or classifier unavailable | Explicit incomplete status; approved surface outage policy, never silently certify content |
| Context unavailable | Record unknown or unavailable; do not infer guilt or innocence |
| Report delivery unavailable | Preserve source report and retry reliably |
| Domain action unavailable | Preserve operation and reconcile; retain visible partial status |
| Decision no longer matches version | Owner rejects stale or reconciles under approved policy |
| Review data access denied | Record limitation; use authorized evidence only |
| Appeal cannot restore prior state | Explicit corrective limitation and communication |

Fail-open/closed/defer remains product-approved per surface and category, with deadlines, bounded retries and local safety invariants. Design monitoring for backlog age, decision latency, assessment completeness, receipt lag, unresolved actions and review workload; alert thresholds depend on approved SLOs. Logs must not contain unnecessary private content or credentials.

Identity: I0 scoped ref; I1 authorized interaction context; I2 restricted safety correlation; I3 exceptional controlled resolution. Moderation does not own identity, and public reveal is independent from internal safety resolution. Retention categories: routine content (avoid persistence), assessment findings, case evidence, decisions, receipts, appeal records and identity-access logs. Establish justified retention and deletion periods, source deletion coordination, least-privilege access, access audit and authorized evidence holds before release. No global account sanction until Auth ownership is verified.

## 11. Migration plan and integration ownership

| Stage | Receiving-team deliverable | Exit evidence |
|---|---|---|
| 1 | Central domain and durable contracts, policies and cases | G1/G2, isolated functional verification |
| 2 | Community report handoff | Source report accepted once, authorized evidence and case status reconciled |
| 3 | Anonymous compatibility and non-enforcing shadow assessments | Existing safety preserved, comparison and visibility/retention semantics documented |
| 4 | Normal Chat integration | DM report and group assessment parity, lifecycle and authorized enforcement verified |
| 5 | Community Messaging / Realtime | Canonical content correction and delivery effects acknowledged; platform/community distinction maintained |
| 6 | Per-capability authority transfer | Signed ownership matrix, no conflicting sanctions, safe rollback and reconciliation |
| 7 | Future expansion | New service audit and approved contracts |

This is a dependency-oriented proposal, not an estimate or permission to deploy. Existing domain owners approve adapter changes; receiving team implements Moderation and jointly agrees who implements each domain adapter. Preserve user blocks, community governance, membership/session lifecycles and canonical persistence. Evaluate dictionaries/patterns/providers for reuse; redesign assessment semantics, central decisions and durable cases/appeals. Do not simply copy the anon moderation tree or reactivate archived Community decisions.

At each cutover define authoritative writer and decision authority, shadow versus active mode, compatible state, operation drain/reconciliation and rollback owner. Shadow processing must not enforce. Retirement requires functional parity, privacy approval and access to legacy history as legitimately required. Rollback preserves committed reports, evidence and decisions; it must not reapply old sanctions or create dual authority.

## 12. Acceptance plan

Runtime evidence is mandatory before production, despite source discovery acceptance.

| Gate | Evidence required |
|---|---|
| G0 Baseline/runtime | Pinned repos and toolchains; isolated installs/builds; tests and local synthetic service startup; actual configuration and ownership confirmed |
| G1 Foundation | Policy versioning, assessment-vs-decision semantics, case/appeal persistence, restart recovery |
| G2 Contracts | Reviewed versioned interfaces, authorization tests, duplicate handling, explicit error outcomes |
| G3 Quality/cost | Representative language/category evaluation, agreed thresholds, abstention, CPU/RAM and latency/throughput benchmarks |
| G4 Enforcement | Authorized domain actions, revision consistency, explicit receipts, duplicate/reordered delivery and partial completion tests |
| G5 Reliability | Controlled dependency outages with safe fixtures, durable report delivery, restart/retry/reconciliation; agreed SLO monitoring |
| G6 Privacy | Scoped data access, anonymous identity protection, retention/deletion and evidence audit verified |
| G7 Migration | Shadow mode cannot enforce, parity evidence, single authority, rollback and reconciliation verified |
| G8 Release | Product policies, capacity, operator readiness, privacy review, domain-owner acceptance and recorded production approval |

Specific validation backlog carried from MOD0R-08/09: anonymous evidence population and visibility/hold semantics; consistency of assessment outputs; appropriate Normal Chat controller role and lifecycle coverage; group assessment linkage; Community report consumer/context retrieval and pending-operation reconciliation; Messaging canonical correction and appeal replacement; deployed broker flags/config and service topology. Use authorized disposable environments and non-destructive synthetic tests, not production user data.

## 13. Open decisions and receiving-team work

| Item | Owner / dependency | Required before |
|---|---|---|
| Product violation categories, severity, contextual policy and sanctions | Product/Trust & Safety | Policy activation |
| Assessment modes including private DM treatment | Product/privacy/domain owners | Integration activation |
| Evidence retention, deletion, disclosure and permitted providers | Privacy/legal and owners | Real user data processing |
| Supported languages/modalities and accuracy/latency/cost targets | Product + implementation team | Model/runtime acceptance |
| Human reviewer roles, staffing, escalation, appeal eligibility and notices | Trust & Safety/product | Operator release |
| Exact schemas/routes/event contracts and adapter ownership | Moderation engineer + domain maintainers | Contract implementation |
| Availability policies, recovery time, throughput and capacity | Operations + domain owners | Release |
| Account authority and cross-service identity correlation | Auth/Profile audit and privacy approval | Global restrictions or correlation |
| Runtime verification of pinned baselines | Receiving team and domain owners | G0 and migration |
| Additional services and unsupported media | Future service owners | Future integration |

The approved architecture is complete enough to transfer design intent; these unresolved details are explicit gates, not permission for the receiving engineer to invent product policy. Implementation schedule and staffing are not estimated in this handoff.

## 14. Evidence index and handoff checklist

MOD-0 original executive, architecture, identity/privacy, surface, disposition, ownership, requirements and verification reports establish initial discovery. Supplemental documents in the source package:

- MOD0R-01 Chat moderation internals; MOD0R-02 decision and policy formulation.
- MOD0R-03 portability analysis; MOD0R-04 Community intent.
- MOD0R-05 Messaging lifecycle; MOD0R-06 enforcement semantics.
- MOD0R-07 capability ownership; MOD0R-08 source closure and verification.
- MOD0R-09 Normal Chat; MOD0R-10 cross-domain comparison.
- Chalant-MOD-0R-Architecture-Handoff.md consolidates the designated supplements.

Provide this specification alongside the MOD-0/MOD-0R audit package. The receiving engineer acknowledges M1–M12, confirms the baseline, proposes concrete contracts and estimates, identifies unresolved product/privacy decisions, and produces an implementation plan and acceptance matrix for review. No implementation or deployment is included in this delivery.
