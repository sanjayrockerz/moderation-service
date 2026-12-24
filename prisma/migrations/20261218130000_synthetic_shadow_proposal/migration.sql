CREATE TABLE synthetic_shadow_proposal (
  simulation_id VARCHAR(128) PRIMARY KEY CHECK (simulation_id ~ '^synthetic:shadow:[a-f0-9]{32}$'),
  decision_id VARCHAR(128) NOT NULL UNIQUE REFERENCES synthetic_decision_record(decision_id) ON DELETE RESTRICT,
  subject_ref VARCHAR(128) NOT NULL,
  source_revision VARCHAR(128) NOT NULL,
  policy_id VARCHAR(128) NOT NULL,
  policy_version INTEGER NOT NULL CHECK (policy_version > 0),
  proposed_action VARCHAR(32) NOT NULL CHECK (proposed_action IN ('SYNTHETIC_REVIEW_QUEUE','NO_DOMAIN_CHANGE')),
  explanation_ref VARCHAR(128) NOT NULL,
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE TRIGGER synthetic_shadow_proposal_immutable BEFORE UPDATE OR DELETE ON synthetic_shadow_proposal
  FOR EACH ROW EXECUTE FUNCTION reject_synthetic_readiness_history_mutation();

ALTER TABLE synthetic_rollout_event
  ADD COLUMN legacy_outcome VARCHAR(32),
  ADD COLUMN candidate_outcome VARCHAR(32),
  ADD CONSTRAINT synthetic_rollout_observation_pair CHECK (
    (legacy_outcome IS NULL AND candidate_outcome IS NULL) OR
    (action = 'OBSERVE' AND legacy_outcome IN ('REVIEW_REQUIRED','NO_MATCH','INSUFFICIENT_CONTEXT')
      AND candidate_outcome IN ('REVIEW_REQUIRED','NO_MATCH','INSUFFICIENT_CONTEXT','TIMEOUT','STALE','PARTIAL_FAILURE','UNAVAILABLE')
      AND legacy_outcome IS NOT NULL AND candidate_outcome IS NOT NULL)
  );
