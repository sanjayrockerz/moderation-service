-- CreateEnum
CREATE TYPE "SyntheticCasePurpose" AS ENUM ('TEST_ONLY');

-- CreateEnum
CREATE TYPE "SyntheticCaseRelationKind" AS ENUM ('DUPLICATE_OF', 'RELATED_TO');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CaseAction" ADD VALUE 'REOPEN_CASE';
ALTER TYPE "CaseAction" ADD VALUE 'RELATE_CASE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "CaseAuditAction" ADD VALUE 'CASE_REOPENED';
ALTER TYPE "CaseAuditAction" ADD VALUE 'CASE_DUPLICATE_LINKED';
ALTER TYPE "CaseAuditAction" ADD VALUE 'CASE_RELATED_LINKED';

-- AlterTable
ALTER TABLE "synthetic_case" ADD COLUMN     "purpose" "SyntheticCasePurpose" NOT NULL DEFAULT 'TEST_ONLY';

-- CreateTable
CREATE TABLE "synthetic_case_relation" (
    "id" UUID NOT NULL,
    "case_id" UUID NOT NULL,
    "related_case_id" UUID NOT NULL,
    "relation" "SyntheticCaseRelationKind" NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "synthetic_case_relation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "synthetic_case_relation_case_id_related_case_id_relation_key" ON "synthetic_case_relation"("case_id", "related_case_id", "relation");

-- AddForeignKey
ALTER TABLE "synthetic_case_relation" ADD CONSTRAINT "synthetic_case_relation_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "synthetic_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "synthetic_case_relation" ADD CONSTRAINT "synthetic_case_relation_related_case_id_fkey" FOREIGN KEY ("related_case_id") REFERENCES "synthetic_case"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "synthetic_case_relation"
    ADD CONSTRAINT "synthetic_case_relation_no_self_check"
        CHECK ("case_id" <> "related_case_id");

CREATE OR REPLACE FUNCTION guard_synthetic_case_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'synthetic case rows cannot be deleted' USING ERRCODE = '55000';
    END IF;
    IF NEW."id" <> OLD."id"
        OR NEW."case_key" <> OLD."case_key"
        OR NEW."synthetic_only" <> OLD."synthetic_only"
        OR NEW."purpose" <> OLD."purpose"
        OR NEW."created_at" <> OLD."created_at" THEN
        RAISE EXCEPTION 'synthetic case identity/purpose is immutable' USING ERRCODE = '55000';
    END IF;
    IF NEW."revision" <> OLD."revision" + 1 THEN
        RAISE EXCEPTION 'synthetic case revision must increment by one' USING ERRCODE = '55000';
    END IF;
    IF NEW."status" <> OLD."status"
        AND NOT ((OLD."status" = 'OPEN' AND NEW."status" = 'CLOSED')
            OR (OLD."status" = 'CLOSED' AND NEW."status" = 'OPEN')) THEN
        RAISE EXCEPTION 'synthetic case lifecycle transition is not allowed' USING ERRCODE = '55000';
    END IF;
    IF OLD."status" = 'CLOSED'
        AND (NEW."status" <> 'OPEN'
            OR NEW."assigned_to_ref" IS DISTINCT FROM OLD."assigned_to_ref") THEN
        RAISE EXCEPTION 'closed synthetic cases may only be reopened' USING ERRCODE = '55000';
    END IF;
    IF NEW."assigned_to_ref" IS NOT NULL
        AND NEW."assigned_to_ref" NOT LIKE 'synthetic:%' THEN
        RAISE EXCEPTION 'case assignee must be synthetic' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE FUNCTION require_open_synthetic_cases_for_relation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    from_status "SyntheticCaseStatus";
    to_status "SyntheticCaseStatus";
BEGIN
    SELECT "status" INTO from_status FROM "synthetic_case"
    WHERE "id" = NEW."case_id" AND "synthetic_only";
    SELECT "status" INTO to_status FROM "synthetic_case"
    WHERE "id" = NEW."related_case_id" AND "synthetic_only";
    IF from_status IS DISTINCT FROM 'OPEN' OR to_status IS DISTINCT FROM 'OPEN' THEN
        RAISE EXCEPTION 'case relations require open synthetic cases' USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "synthetic_case_relation_open_parent"
    BEFORE INSERT ON "synthetic_case_relation"
    FOR EACH ROW EXECUTE FUNCTION require_open_synthetic_cases_for_relation();
CREATE TRIGGER "synthetic_case_relation_append_only"
    BEFORE UPDATE OR DELETE ON "synthetic_case_relation"
    FOR EACH ROW EXECUTE FUNCTION reject_synthetic_case_row_mutation();
