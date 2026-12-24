CREATE TABLE synthetic_rollout_rehearsal (
  ref VARCHAR(96) PRIMARY KEY CHECK (ref ~ '^synthetic:rollout:[a-z0-9][a-z0-9-]{0,63}$'),
  phase VARCHAR(32) NOT NULL CHECK (phase IN ('SOURCE','SHADOW','SIMULATED_MODERATION')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  generation INTEGER NOT NULL CHECK (generation > 0),
  observations INTEGER NOT NULL CHECK (observations >= 0),
  mismatches INTEGER NOT NULL CHECK (mismatches >= 0 AND mismatches <= observations)
);
CREATE TABLE synthetic_rollout_event (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rehearsal_ref VARCHAR(96) NOT NULL REFERENCES synthetic_rollout_rehearsal(ref) ON DELETE RESTRICT,
  request_ref VARCHAR(96) NOT NULL CHECK (request_ref ~ '^synthetic:rollout-request:[a-z0-9][a-z0-9-]{0,63}$'),
  fingerprint CHAR(64) NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  action VARCHAR(32) NOT NULL CHECK (action IN ('START_SHADOW','OBSERVE','SIMULATE_TRANSFER','ROLLBACK')),
  phase VARCHAR(32) NOT NULL CHECK (phase IN ('SOURCE','SHADOW','SIMULATED_MODERATION')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  generation INTEGER NOT NULL CHECK (generation > 0),
  observations INTEGER NOT NULL CHECK (observations >= 0),
  mismatches INTEGER NOT NULL CHECK (mismatches >= 0 AND mismatches <= observations),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  UNIQUE (rehearsal_ref, request_ref),
  UNIQUE (rehearsal_ref, revision)
);
CREATE TABLE synthetic_identity_access_audit (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_ref VARCHAR(128) NOT NULL CHECK (request_ref ~ '^synthetic:identity-request:[a-z0-9][a-z0-9-]{0,63}$'),
  source_system VARCHAR(64) NOT NULL CHECK (source_system ~ '^[a-z][a-z0-9-]{0,62}$'),
  purpose_ref VARCHAR(80) NOT NULL CHECK (purpose_ref ~ '^purpose:[a-z0-9][a-z0-9.-]{0,63}$'),
  outcome VARCHAR(32) NOT NULL CHECK (outcome IN ('DENIED','AUTHORIZATION_UNAVAILABLE','AUTHORIZED','RESOLVED','NOT_FOUND','STALE','UNAVAILABLE')),
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX synthetic_identity_access_audit_request_ref_created_at_idx
  ON synthetic_identity_access_audit(request_ref, created_at);
CREATE FUNCTION reject_synthetic_readiness_history_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'synthetic readiness history is append only';
END;
$$;
CREATE TRIGGER synthetic_rollout_event_immutable BEFORE UPDATE OR DELETE ON synthetic_rollout_event
  FOR EACH ROW EXECUTE FUNCTION reject_synthetic_readiness_history_mutation();
CREATE TRIGGER synthetic_identity_access_audit_immutable BEFORE UPDATE OR DELETE ON synthetic_identity_access_audit
  FOR EACH ROW EXECUTE FUNCTION reject_synthetic_readiness_history_mutation();
