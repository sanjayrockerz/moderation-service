CREATE TYPE "SyntheticCommunityIntakeStatus" AS ENUM ('PENDING', 'RETRYABLE_FAILURE', 'ACCEPTED', 'TERMINAL_FAILURE');
CREATE TYPE "SyntheticCommunityIntakeEventType" AS ENUM ('RECEIVED', 'ATTEMPTED', 'ACCEPTED', 'RETRY_SCHEDULED', 'TERMINAL_FAILURE');

CREATE TABLE "synthetic_community_report_inbox" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "event_ref" VARCHAR(128) NOT NULL,
  "report_ref" VARCHAR(128) NOT NULL,
  "community_ref" VARCHAR(128) NOT NULL,
  "semantic_hash" CHAR(64) NOT NULL,
  "status" "SyntheticCommunityIntakeStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMPTZ(6),
  "case_key" VARCHAR(128),
  "case_revision" INTEGER,
  "failure_code" VARCHAR(64),
  "synthetic_only" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "synthetic_community_report_inbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "community_inbox_synthetic_only" CHECK ("synthetic_only" = TRUE),
  CONSTRAINT "community_inbox_refs_synthetic" CHECK (
    "event_ref" LIKE 'synthetic:event:%' AND
    "report_ref" LIKE 'synthetic:community-report:%' AND
    "community_ref" LIKE 'synthetic:community:%'
  ),
  CONSTRAINT "community_inbox_attempts_bounded" CHECK ("attempts" BETWEEN 0 AND 5),
  CONSTRAINT "community_inbox_terminal_has_code" CHECK ("status" <> 'TERMINAL_FAILURE' OR "failure_code" IS NOT NULL),
  CONSTRAINT "community_inbox_accepted_has_case" CHECK ("status" <> 'ACCEPTED' OR ("case_key" LIKE 'synthetic:case:%' AND "case_revision" > 0))
);
CREATE UNIQUE INDEX "synthetic_community_report_inbox_event_ref_key" ON "synthetic_community_report_inbox"("event_ref");
CREATE UNIQUE INDEX "synthetic_community_report_inbox_report_ref_key" ON "synthetic_community_report_inbox"("report_ref");
CREATE INDEX "synthetic_community_report_inbox_status_next_attempt_at_created_at_idx" ON "synthetic_community_report_inbox"("status", "next_attempt_at", "created_at");

CREATE TABLE "synthetic_community_report_inbox_event" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "inbox_id" UUID NOT NULL,
  "attempt" INTEGER NOT NULL,
  "event_type" "SyntheticCommunityIntakeEventType" NOT NULL,
  "failure_code" VARCHAR(64),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "synthetic_community_report_inbox_event_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "community_inbox_event_attempt_bounded" CHECK ("attempt" BETWEEN 0 AND 5),
  CONSTRAINT "community_inbox_event_failure_code_synthetic" CHECK ("failure_code" IS NULL OR "failure_code" ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  CONSTRAINT "synthetic_community_report_inbox_event_inbox_id_fkey" FOREIGN KEY ("inbox_id") REFERENCES "synthetic_community_report_inbox"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "synthetic_community_report_inbox_event_inbox_id_attempt_event_type_key" ON "synthetic_community_report_inbox_event"("inbox_id", "attempt", "event_type");
CREATE INDEX "synthetic_community_report_inbox_event_inbox_id_created_at_idx" ON "synthetic_community_report_inbox_event"("inbox_id", "created_at");

CREATE FUNCTION prevent_community_inbox_event_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'community report inbox events are append-only';
END;
$$;
CREATE TRIGGER synthetic_community_report_inbox_event_immutable
  BEFORE UPDATE OR DELETE ON "synthetic_community_report_inbox_event"
  FOR EACH ROW EXECUTE FUNCTION prevent_community_inbox_event_mutation();

CREATE FUNCTION guard_community_inbox_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."event_ref" <> OLD."event_ref" OR NEW."report_ref" <> OLD."report_ref" OR
     NEW."community_ref" <> OLD."community_ref" OR NEW."semantic_hash" <> OLD."semantic_hash" OR
     NEW."synthetic_only" <> TRUE THEN
    RAISE EXCEPTION 'community inbox identity is immutable';
  END IF;
  IF OLD."status" IN ('ACCEPTED', 'TERMINAL_FAILURE') AND NEW."status" <> OLD."status" THEN
    RAISE EXCEPTION 'community inbox terminal state is immutable';
  END IF;
  IF NEW."attempts" < OLD."attempts" OR NEW."attempts" > 5 THEN
    RAISE EXCEPTION 'community inbox attempts must increase within the retry bound';
  END IF;
  NEW."updated_at" = CURRENT_TIMESTAMP;
  RETURN NEW;
END;
$$;
CREATE TRIGGER synthetic_community_report_inbox_transition_guard
  BEFORE UPDATE ON "synthetic_community_report_inbox"
  FOR EACH ROW EXECUTE FUNCTION guard_community_inbox_transition();
