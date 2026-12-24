-- Narrow the database transition graph to the local coordination service's
-- actual command lifecycle and ensure every changed state is receipt-backed.
CREATE OR REPLACE FUNCTION guard_synthetic_enforcement_operation_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.idempotency_key <> OLD.idempotency_key OR NEW.domain <> OLD.domain OR NEW.action <> OLD.action
    OR NEW.scope <> OLD.scope OR NEW.target_reference <> OLD.target_reference
    OR NEW.decision_reference <> OLD.decision_reference OR NEW.policy_version_reference <> OLD.policy_version_reference
    OR NEW.expected_generation <> OLD.expected_generation OR NOT NEW.synthetic_only
    OR NEW.created_at <> OLD.created_at OR NEW.revision <> OLD.revision + 1 THEN
    RAISE EXCEPTION 'operation identity is immutable and revisions advance by one';
  END IF;

  IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'PENDING' AND NEW.status IN ('IN_PROGRESS', 'SUPERSEDED')) OR
    (OLD.status = 'IN_PROGRESS' AND NEW.status IN ('PARTIALLY_APPLIED', 'APPLIED', 'FAILED', 'STALE')) OR
    (OLD.status IN ('PARTIALLY_APPLIED', 'FAILED') AND NEW.status = 'IN_PROGRESS')
  ) THEN RAISE EXCEPTION 'invalid synthetic enforcement status transition'; END IF;

  IF NEW.status = 'IN_PROGRESS' AND NEW.status <> OLD.status THEN
    IF NEW.attempt_count <> OLD.attempt_count + 1 OR NEW.retry_at IS NOT NULL THEN
      RAISE EXCEPTION 'starting an attempt increments count once and clears retry time';
    END IF;
  ELSIF NEW.attempt_count <> OLD.attempt_count THEN
    RAISE EXCEPTION 'attempt count changes only when an attempt starts';
  END IF;

  IF NEW.superseded_by_key IS DISTINCT FROM OLD.superseded_by_key
    AND NOT (OLD.status = 'PENDING' AND NEW.status = 'SUPERSEDED'
      AND OLD.attempt_count = 0 AND NEW.superseded_by_key IS NOT NULL) THEN
    RAISE EXCEPTION 'only an unattempted pending operation can be superseded';
  END IF;

  IF NEW.status = OLD.status THEN
    IF OLD.status NOT IN ('PARTIALLY_APPLIED', 'FAILED') OR NEW.retry_at IS NULL
      OR NEW.retry_at <= clock_timestamp() OR NEW.superseded_by_key IS DISTINCT FROM OLD.superseded_by_key THEN
      RAISE EXCEPTION 'same-status updates are limited to explicit future retry scheduling';
    END IF;
  ELSIF NEW.status IN ('PARTIALLY_APPLIED', 'APPLIED', 'FAILED', 'STALE') THEN
    IF NOT EXISTS (
      SELECT 1 FROM synthetic_enforcement_receipt r WHERE r.operation_id = NEW.id
        AND r.state_applied AND r.outcome::text = NEW.status::text
        AND r.attempt_number = OLD.attempt_count
    ) THEN RAISE EXCEPTION 'operation status requires a matching state-applied receipt'; END IF;
  END IF;

  IF NEW.status IN ('APPLIED', 'STALE', 'SUPERSEDED') AND NEW.retry_at IS NOT NULL THEN
    RAISE EXCEPTION 'terminal operation cannot be scheduled for retry';
  END IF;
  RETURN NEW;
END; $$;
