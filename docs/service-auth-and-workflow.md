# Local decision workflow and service authentication

The local synthetic endpoint is `POST /internal/synthetic/community-reports/process`.
It is off by default and unavailable in production. Enabling it requires
`SYNTHETIC_CASES_ENABLED=true`, a local role token, loopback binding and
`SYNTHETIC_WORKFLOW_ENABLED=true`. The existing local role token does not
authenticate this endpoint. Use a signed service token instead.

## Service identity

Configure a trusted RSA public key of at least 2048 bits, issuer, audience and
server-owned grants using the four `SERVICE_AUTH_*` settings in `.env.example`.
The grant JSON contains objects with `subject`, `operations` and `sources`.
The only registered operation is `PROCESS_COMMUNITY_REPORT` for
`community-service`. The signed token must use RS256, have a JWT header,
and contain only `iss`, `aud`, `sub`, `iat`, `exp` and optional `nbf`.
Tokens expire within five minutes. No token-supplied key, role or grant is trusted.
The service reference is derived from the verified issuer and subject. The
guard records allowed, denied and unauthenticated access in an append-only
PostgreSQL audit table before proceeding. Audit failure denies access.

The route accepts the strict synthetic workflow contract in
`src/modules/workflow/synthetic-community-decision-workflow.service.ts`.
Its context source echoes synthetic references only. It does not fetch Community
data. A completed intake can be retried after an interrupted decision write.
Decision records link to the central case and retain policy version and provenance.
Identical requests replay the recorded result; changed input under the same
scoped key conflicts. No enforcement adapter is called.

## Limits

The handoff does not contain a real source revision. Its synthetic revision is
a fixture, and cannot establish source freshness. Legacy decisions have no
asserted case link and are not backfilled. The migration and Nest application
restart replay passed on disposable PostgreSQL. A separate operating-system
process restart remains untested. Production identity issuance, key rotation,
transport security, source grants, revocation, audit access and operational
ownership require Security and service-owner approval. Real source access,
policy activation and enforcement remain disabled.
