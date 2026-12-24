# Architecture

**Status:** approved direction plus proposed implementation detail. See the approved decision inventory in the engineering handoff (M1–M12). This document does not approve product policies or wire contracts.

## Shape

Start with one independently deployable NestJS/TypeScript modular monolith and PostgreSQL/Prisma. Nest modules are boundaries inside one service, not separate deployments. Use a REST API for synchronous calls and PostgreSQL transactional outbox/inbox patterns where durable cross-owner delivery is needed. Do not require Redis, Kafka, a vector database, Kubernetes, or a separate inference worker at foundation.

```mermaid
flowchart LR
  API[API and service auth] --> Intake[Reports and assessments]
  API --> Cases[Cases and review]
  API --> Appeals[Appeals]
  Intake --> Policy[Policy and decision]
  Cases --> Policy
  Appeals --> Policy
  Policy --> Ops[Enforcement operations]
  Ops --> Outbox[Durable delivery and receipts]
  Intake --> DB[(PostgreSQL / Prisma)]
  Cases --> DB
  Policy --> DB
  Appeals --> DB
  Ops --> DB
```

## Module responsibilities

| Module | Owns | Must not own |
|---|---|---|
| Identity references and authorization | Scoped subject references, service/reviewer authorization checks and access audit | Canonical identities, account lifecycle, public identity disclosure |
| Assessment | Assessment requests, normalized findings, uncertainty and provider provenance | Final policy decisions or domain content lifecycle |
| Policy and decisions | Versioned policy evaluation, decision rationale and immutable decision history | Product policy invention; domain enforcement |
| Reports and cases | Durable report handoff, case association, evidence references, review workflow | Source report truth or bulk external content replication |
| Appeals | Appeal eligibility/workflow, independent review record and resulting decision | Automatic restoration guarantees |
| Enforcement operations | Authorized operation records, idempotency, delivery status, receipts and reconciliation | Applying domain state changes |
| Audit and retention | Minimal audit events, retention metadata and access evidence | General analytics warehouse or unrestricted content archive |
| Persistence/outbox adapters | Prisma repositories and transactional delivery machinery | Domain or policy rules |

## Dependency rules

- API/controllers depend on application use cases, not Prisma models.
- Application use cases orchestrate domain logic through ports.
- Domain code is framework- and persistence-independent; policy decisions are deterministic from explicit versioned inputs.
- Infrastructure implements repository, clock, ID, authorization and delivery ports and depends inward on those ports.
- A module may call another module only through an explicit application contract. No cross-module repository imports or shared-table writes.
- Provider-specific classifiers sit behind a narrow assessment port. No provider chooses policy outcomes.
- Enforcement coordination emits authorized commands; the domain owner validates scope/version, applies effects and returns a receipt.

## Durability and consistency

PostgreSQL is authoritative for policy versions, assessments needed for decisions, cases, decisions, appeals, enforcement operations, receipts, audit references and outbox state. Use immutable/versioned policy and decision records, stable idempotency keys, transactional outbox writes, and explicit `pending`, `applied`, `partial`, `failed`, `stale` or `superseded` outcomes. Do not promise exactly-once transport; require idempotent owner effects and reconciliation. Redis may later cache ephemeral data only. A broker is optional and must fit a verified deployment contract.

## Security baseline (phase 1 gate)

Use service-to-service authentication and least privilege; separate reviewer roles; validate typed inputs; redact content and secrets from logs; protect database credentials; define threat boundaries, retention and deletion behavior before real data; audit evidence access; apply request size/time limits and safe error responses. Use synthetic fixtures only until privacy and access gates are approved. Security control selection and deployment specifics remain implementation tasks, not verified behavior.

## Deployment evolution

Keep interfaces process-local within the modular monolith unless operational evidence justifies a separately scaled worker. A CPU inference worker is optional after representative workload, isolation, licensing, latency and operational costs are measured. No paid LLM, custom model training, or GPU dependency is in scope.
