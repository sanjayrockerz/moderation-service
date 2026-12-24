-- CreateEnum
CREATE TYPE "SyntheticCaseStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "CaseSubjectKind" AS ENUM ('CONTENT', 'INTERACTION', 'BEHAVIOR', 'INDIVIDUAL_ACTOR', 'COLLECTIVE_ENTITY');

-- CreateEnum
CREATE TYPE "CaseAuditAction" AS ENUM ('CASE_CREATED', 'CASE_READ', 'SUBJECT_ASSOCIATED', 'SOURCE_REFERENCE_ASSOCIATED', 'CASE_ASSIGNED', 'CASE_CLOSED', 'EVIDENCE_REFERENCE_ADDED', 'AUTHORIZATION_DENIED');

-- CreateEnum
CREATE TYPE "CaseAuditOutcome" AS ENUM ('ALLOWED', 'DENIED');

-- CreateEnum
CREATE TYPE "CaseAction" AS ENUM ('READ_CASE', 'CREATE_CASE', 'ASSOCIATE_SUBJECT', 'ASSOCIATE_SOURCE', 'ASSIGN_CASE', 'CLOSE_CASE', 'ADD_EVIDENCE_REFERENCE');

-- CreateTable
CREATE TABLE "synthetic_case" (
    "id" UUID NOT NULL,
    "case_key" VARCHAR(128) NOT NULL,
    "status" "SyntheticCaseStatus" NOT NULL DEFAULT 'OPEN',
    "assigned_to_ref" VARCHAR(128),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "synthetic_only" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "synthetic_case_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synthetic_case_subject" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "source_system" VARCHAR(64) NOT NULL DEFAULT 'synthetic-test',
    "kind" "CaseSubjectKind" NOT NULL,
    "local_id" VARCHAR(128) NOT NULL,
    "revision" VARCHAR(128) NOT NULL DEFAULT 'synthetic:unspecified',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "synthetic_case_subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synthetic_case_source_ref" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "source_system" VARCHAR(64) NOT NULL DEFAULT 'synthetic-test',
    "record_type" VARCHAR(128) NOT NULL,
    "local_id" VARCHAR(128) NOT NULL,
    "revision" VARCHAR(128) NOT NULL DEFAULT 'synthetic:unspecified',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "synthetic_case_source_ref_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synthetic_case_evidence_ref" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "evidence_key" VARCHAR(128) NOT NULL,
    "reference_kind" VARCHAR(32) NOT NULL DEFAULT 'SOURCE_RECORD_REF',
    "source_system" VARCHAR(64) NOT NULL DEFAULT 'synthetic-test',
    "record_type" VARCHAR(128) NOT NULL,
    "local_id" VARCHAR(128) NOT NULL,
    "source_revision" VARCHAR(128) NOT NULL DEFAULT 'synthetic:unspecified',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "synthetic_case_evidence_ref_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synthetic_case_audit_event" (
    "id" UUID NOT NULL,
    "case_id" UUID,
    "case_key" VARCHAR(128) NOT NULL,
    "action" "CaseAuditAction" NOT NULL,
    "attempted_action" "CaseAction",
    "actor_ref" VARCHAR(128),
    "outcome" "CaseAuditOutcome" NOT NULL,
    "synthetic_only" BOOLEAN NOT NULL DEFAULT true,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "synthetic_case_audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "synthetic_case_case_key_key" ON "synthetic_case"("case_key");

-- CreateIndex
CREATE INDEX "synthetic_case_status_updated_at_idx" ON "synthetic_case"("status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "synthetic_case_subject_case_id_kind_local_id_revision_key" ON "synthetic_case_subject"("case_id", "kind", "local_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "synthetic_case_source_ref_case_id_source_system_record_type_key" ON "synthetic_case_source_ref"("case_id", "source_system", "record_type", "local_id", "revision");

-- CreateIndex
CREATE UNIQUE INDEX "synthetic_case_evidence_ref_case_id_evidence_key_key" ON "synthetic_case_evidence_ref"("case_id", "evidence_key");

-- CreateIndex
CREATE INDEX "synthetic_case_audit_event_case_key_occurred_at_idx" ON "synthetic_case_audit_event"("case_key", "occurred_at");

-- CreateIndex
CREATE INDEX "synthetic_case_audit_event_case_id_occurred_at_idx" ON "synthetic_case_audit_event"("case_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "synthetic_case_subject" ADD CONSTRAINT "synthetic_case_subject_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "synthetic_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "synthetic_case_source_ref" ADD CONSTRAINT "synthetic_case_source_ref_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "synthetic_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "synthetic_case_evidence_ref" ADD CONSTRAINT "synthetic_case_evidence_ref_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "synthetic_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "synthetic_case_audit_event" ADD CONSTRAINT "synthetic_case_audit_event_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "synthetic_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- These tables are deliberately synthetic-only. No source content or production identifiers fit this schema.
ALTER TABLE "synthetic_case"
    ADD CONSTRAINT "synthetic_case_test_only_check"
        CHECK ("synthetic_only" AND "case_key" LIKE 'synthetic:case:%'),
    ADD CONSTRAINT "synthetic_case_assignee_check"
        CHECK ("assigned_to_ref" IS NULL OR "assigned_to_ref" LIKE 'synthetic:%');

ALTER TABLE "synthetic_case_subject"
    ADD CONSTRAINT "synthetic_case_subject_synthetic_values_check"
        CHECK ("source_system" = 'synthetic-test'
            AND "local_id" LIKE 'synthetic:%'
            AND "revision" LIKE 'synthetic:%');

ALTER TABLE "synthetic_case_source_ref"
    ADD CONSTRAINT "synthetic_case_source_ref_synthetic_values_check"
        CHECK ("source_system" = 'synthetic-test'
            AND "record_type" LIKE 'synthetic:%'
            AND "local_id" LIKE 'synthetic:%'
            AND "revision" LIKE 'synthetic:%');

ALTER TABLE "synthetic_case_evidence_ref"
    ADD CONSTRAINT "synthetic_case_evidence_ref_synthetic_values_check"
        CHECK ("evidence_key" LIKE 'synthetic:%'
            AND "reference_kind" = 'SOURCE_RECORD_REF'
            AND "source_system" = 'synthetic-test'
            AND "record_type" LIKE 'synthetic:%'
            AND "local_id" LIKE 'synthetic:%'
            AND "source_revision" LIKE 'synthetic:%');

ALTER TABLE "synthetic_case_audit_event"
    ADD CONSTRAINT "synthetic_case_audit_test_only_check"
        CHECK ("synthetic_only" AND "case_key" LIKE 'synthetic:case:%'),
    ADD CONSTRAINT "synthetic_case_audit_actor_outcome_check"
        CHECK (("action" = 'AUTHORIZATION_DENIED'
                AND "outcome" = 'DENIED'
                AND "actor_ref" IS NULL
                AND "attempted_action" IS NOT NULL
                AND "case_id" IS NULL)
            OR ("action" <> 'AUTHORIZATION_DENIED'
                AND "outcome" = 'ALLOWED'
                AND "actor_ref" LIKE 'synthetic:%'
                AND "attempted_action" IS NULL));

CREATE FUNCTION guard_synthetic_case_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'synthetic case rows cannot be deleted' USING ERRCODE = '55000';
    END IF;
    IF NEW."id" <> OLD."id"
        OR NEW."case_key" <> OLD."case_key"
        OR NEW."synthetic_only" <> OLD."synthetic_only"
        OR NEW."created_at" <> OLD."created_at" THEN
        RAISE EXCEPTION 'synthetic case identity is immutable' USING ERRCODE = '55000';
    END IF;
    IF NEW."revision" <> OLD."revision" + 1 THEN
        RAISE EXCEPTION 'synthetic case revision must increment by one' USING ERRCODE = '55000';
    END IF;
    IF OLD."status" = 'CLOSED' THEN
        RAISE EXCEPTION 'closed synthetic cases cannot be changed' USING ERRCODE = '55000';
    END IF;
    IF NEW."status" <> OLD."status"
        AND NOT (OLD."status" = 'OPEN' AND NEW."status" = 'CLOSED') THEN
        RAISE EXCEPTION 'synthetic case lifecycle transition is not allowed' USING ERRCODE = '55000';
    END IF;
    IF NEW."assigned_to_ref" IS NOT NULL
        AND NEW."assigned_to_ref" NOT LIKE 'synthetic:%' THEN
        RAISE EXCEPTION 'case assignee must be synthetic' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION reject_synthetic_case_row_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% rows are append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$;

CREATE FUNCTION require_open_synthetic_case_for_reference() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    case_status "SyntheticCaseStatus";
BEGIN
    SELECT "status" INTO case_status
    FROM "synthetic_case"
    WHERE "id" = NEW."case_id" AND "synthetic_only";
    IF case_status IS DISTINCT FROM 'OPEN' THEN
        RAISE EXCEPTION 'references can only be associated with an open synthetic case' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "synthetic_case_lifecycle_guard"
    BEFORE UPDATE OR DELETE ON "synthetic_case"
    FOR EACH ROW EXECUTE FUNCTION guard_synthetic_case_update();
CREATE TRIGGER "synthetic_case_subject_append_only"
    BEFORE UPDATE OR DELETE ON "synthetic_case_subject"
    FOR EACH ROW EXECUTE FUNCTION reject_synthetic_case_row_mutation();
CREATE TRIGGER "synthetic_case_source_ref_append_only"
    BEFORE UPDATE OR DELETE ON "synthetic_case_source_ref"
    FOR EACH ROW EXECUTE FUNCTION reject_synthetic_case_row_mutation();
CREATE TRIGGER "synthetic_case_evidence_ref_append_only"
    BEFORE UPDATE OR DELETE ON "synthetic_case_evidence_ref"
    FOR EACH ROW EXECUTE FUNCTION reject_synthetic_case_row_mutation();
CREATE TRIGGER "synthetic_case_audit_append_only"
    BEFORE UPDATE OR DELETE ON "synthetic_case_audit_event"
    FOR EACH ROW EXECUTE FUNCTION reject_synthetic_case_row_mutation();
CREATE TRIGGER "synthetic_case_subject_open_parent"
    BEFORE INSERT ON "synthetic_case_subject"
    FOR EACH ROW EXECUTE FUNCTION require_open_synthetic_case_for_reference();
CREATE TRIGGER "synthetic_case_source_ref_open_parent"
    BEFORE INSERT ON "synthetic_case_source_ref"
    FOR EACH ROW EXECUTE FUNCTION require_open_synthetic_case_for_reference();
CREATE TRIGGER "synthetic_case_evidence_ref_open_parent"
    BEFORE INSERT ON "synthetic_case_evidence_ref"
    FOR EACH ROW EXECUTE FUNCTION require_open_synthetic_case_for_reference();
