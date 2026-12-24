ALTER TABLE "synthetic_community_report_inbox"
  ADD CONSTRAINT "community_inbox_hash_hex" CHECK ("semantic_hash" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "community_inbox_retry_state_consistent" CHECK (
    ("status" = 'RETRYABLE_FAILURE' AND "next_attempt_at" IS NOT NULL AND "failure_code" IS NOT NULL) OR
    ("status" IN ('PENDING', 'ACCEPTED', 'TERMINAL_FAILURE') AND "next_attempt_at" IS NULL)
  ),
  ADD CONSTRAINT "community_inbox_case_state_consistent" CHECK (
    ("status" = 'ACCEPTED' AND "case_key" LIKE 'synthetic:case:%' AND "case_revision" > 0) OR
    ("status" <> 'ACCEPTED' AND "case_key" IS NULL AND "case_revision" IS NULL)
  );

CREATE OR REPLACE FUNCTION guard_community_inbox_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."event_ref" <> OLD."event_ref" OR NEW."report_ref" <> OLD."report_ref" OR
     NEW."community_ref" <> OLD."community_ref" OR NEW."semantic_hash" <> OLD."semantic_hash" OR
     NEW."synthetic_only" <> TRUE THEN
    RAISE EXCEPTION 'community inbox identity is immutable';
  END IF;
  IF OLD."status" IN ('ACCEPTED', 'TERMINAL_FAILURE') THEN
    RAISE EXCEPTION 'community inbox terminal state is immutable';
  END IF;
  IF OLD."status" = 'PENDING' AND NEW."status" NOT IN ('PENDING', 'RETRYABLE_FAILURE', 'ACCEPTED', 'TERMINAL_FAILURE') THEN
    RAISE EXCEPTION 'invalid pending community inbox transition';
  END IF;
  IF OLD."status" = 'RETRYABLE_FAILURE' AND NEW."status" NOT IN ('PENDING', 'RETRYABLE_FAILURE', 'ACCEPTED', 'TERMINAL_FAILURE') THEN
    RAISE EXCEPTION 'invalid retryable community inbox transition';
  END IF;
  IF NEW."attempts" < OLD."attempts" OR NEW."attempts" > 5 THEN
    RAISE EXCEPTION 'community inbox attempts must increase within the retry bound';
  END IF;
  NEW."updated_at" = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;
