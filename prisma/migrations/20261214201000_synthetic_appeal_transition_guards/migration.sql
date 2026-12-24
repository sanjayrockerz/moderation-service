ALTER TABLE "synthetic_appeal_audit_event"
  ADD CONSTRAINT "appeal_audit_sequence_positive" CHECK ("sequence" > 0);

CREATE OR REPLACE FUNCTION guard_synthetic_appeal_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."appeal_id" <> OLD."appeal_id" OR NEW."decision_id" <> OLD."decision_id" OR NEW."request_ref" <> OLD."request_ref" OR NEW."appellant_ref" <> OLD."appellant_ref" OR NEW."original_reviewer_ref" <> OLD."original_reviewer_ref" OR NEW."synthetic_only" <> TRUE THEN
    RAISE EXCEPTION 'appeal identity is immutable';
  END IF;
  IF NEW."revision" <> OLD."revision" + 1 THEN
    RAISE EXCEPTION 'appeal revision must advance exactly once';
  END IF;
  IF (OLD."status" = 'SUBMITTED' AND NEW."status" NOT IN ('SUBMITTED', 'UNDER_REVIEW')) OR
     (OLD."status" = 'UNDER_REVIEW' AND NEW."status" NOT IN ('UNDER_REVIEW', 'RESOLVED')) OR
     (OLD."status" = 'RESOLVED' AND NEW."status" <> 'RESOLVED') THEN
    RAISE EXCEPTION 'invalid appeal lifecycle transition';
  END IF;
  IF NEW."assigned_reviewer_ref" IS NOT NULL AND (NEW."assigned_reviewer_ref" = NEW."appellant_ref" OR NEW."assigned_reviewer_ref" = NEW."original_reviewer_ref") THEN
    RAISE EXCEPTION 'appeal reviewer is not independent';
  END IF;
  NEW."updated_at" = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;
