CREATE TYPE "SyntheticAppealStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'RESOLVED');
CREATE TYPE "SyntheticAppealAuditAction" AS ENUM ('APPEAL_SUBMITTED', 'INDEPENDENT_REVIEW_ASSIGNED', 'APPEAL_RESOLVED', 'CORRECTIVE_REQUEST_RECORDED', 'OWNER_RECEIPT_RECORDED');
CREATE TABLE "synthetic_appeal_ledger" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "appeal_id" VARCHAR(128) NOT NULL,
  "decision_id" VARCHAR(128) NOT NULL,
  "request_ref" VARCHAR(128) NOT NULL,
  "appellant_ref" VARCHAR(128) NOT NULL,
  "original_reviewer_ref" VARCHAR(128) NOT NULL,
  "assigned_reviewer_ref" VARCHAR(128),
  "status" "SyntheticAppealStatus" NOT NULL,
  "snapshot" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "synthetic_only" BOOLEAN NOT NULL DEFAULT TRUE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "synthetic_appeal_ledger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "appeal_ledger_synthetic_only" CHECK ("synthetic_only" = TRUE),
  CONSTRAINT "appeal_ledger_refs_synthetic" CHECK (
    "appeal_id" LIKE 'synthetic:appeal:%' AND "decision_id" LIKE 'synthetic:decision:%' AND
    "request_ref" LIKE 'synthetic:%' AND "appellant_ref" LIKE 'synthetic:actor:%' AND
    "original_reviewer_ref" LIKE 'synthetic:actor:%' AND
    ("assigned_reviewer_ref" IS NULL OR "assigned_reviewer_ref" LIKE 'synthetic:actor:%')
  ),
  CONSTRAINT "appeal_ledger_snapshot_object" CHECK (jsonb_typeof("snapshot") = 'object' AND octet_length("snapshot"::text) <= 32768),
  CONSTRAINT "appeal_ledger_revision_positive" CHECK ("revision" > 0)
);
CREATE UNIQUE INDEX "synthetic_appeal_ledger_appeal_id_key" ON "synthetic_appeal_ledger"("appeal_id");
CREATE INDEX "synthetic_appeal_ledger_decision_id_created_at_idx" ON "synthetic_appeal_ledger"("decision_id", "created_at");
CREATE INDEX "synthetic_appeal_ledger_status_updated_at_idx" ON "synthetic_appeal_ledger"("status", "updated_at");
CREATE TABLE "synthetic_appeal_audit_event" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "appeal_id" UUID NOT NULL,
  "sequence" INTEGER NOT NULL,
  "action" "SyntheticAppealAuditAction" NOT NULL,
  "actor_ref" VARCHAR(128) NOT NULL,
  "outcome" VARCHAR(64) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "synthetic_appeal_audit_event_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "appeal_audit_actor_synthetic" CHECK ("actor_ref" LIKE 'synthetic:actor:%'),
  CONSTRAINT "appeal_audit_outcome_bounded" CHECK ("outcome" ~ '^[A-Z][A-Z0-9_]{1,63}$'),
  CONSTRAINT "synthetic_appeal_audit_event_appeal_id_fkey" FOREIGN KEY ("appeal_id") REFERENCES "synthetic_appeal_ledger"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "synthetic_appeal_audit_event_appeal_id_sequence_key" ON "synthetic_appeal_audit_event"("appeal_id", "sequence");
CREATE INDEX "synthetic_appeal_audit_event_appeal_id_created_at_idx" ON "synthetic_appeal_audit_event"("appeal_id", "created_at");
CREATE FUNCTION prevent_synthetic_appeal_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'appeal audit events are append-only'; END; $$;
CREATE TRIGGER synthetic_appeal_audit_immutable BEFORE UPDATE OR DELETE ON "synthetic_appeal_audit_event" FOR EACH ROW EXECUTE FUNCTION prevent_synthetic_appeal_audit_mutation();
CREATE FUNCTION guard_synthetic_appeal_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."appeal_id" <> OLD."appeal_id" OR NEW."decision_id" <> OLD."decision_id" OR NEW."request_ref" <> OLD."request_ref" OR NEW."appellant_ref" <> OLD."appellant_ref" OR NEW."original_reviewer_ref" <> OLD."original_reviewer_ref" OR NEW."synthetic_only" <> TRUE THEN RAISE EXCEPTION 'appeal identity is immutable'; END IF;
  IF NEW."revision" <> OLD."revision" + 1 THEN RAISE EXCEPTION 'appeal revision must advance exactly once'; END IF;
  IF OLD."status" = 'RESOLVED' AND NEW."status" <> 'RESOLVED' THEN RAISE EXCEPTION 'resolved appeal cannot reopen'; END IF;
  IF NEW."assigned_reviewer_ref" IS NOT NULL AND (NEW."assigned_reviewer_ref" = NEW."appellant_ref" OR NEW."assigned_reviewer_ref" = NEW."original_reviewer_ref") THEN RAISE EXCEPTION 'appeal reviewer is not independent'; END IF;
  NEW."updated_at" = CURRENT_TIMESTAMP; RETURN NEW;
END; $$;
CREATE TRIGGER synthetic_appeal_update_guard BEFORE UPDATE ON "synthetic_appeal_ledger" FOR EACH ROW EXECUTE FUNCTION guard_synthetic_appeal_update();
