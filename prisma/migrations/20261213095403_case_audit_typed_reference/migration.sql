-- AlterTable
ALTER TABLE "synthetic_case_audit_event" ADD COLUMN     "reference_revision" VARCHAR(128),
ADD COLUMN     "reference_type" VARCHAR(128);

-- Replace the earlier key-only constraint with a typed, revision-aware link.
-- Keep older append-only test audit events visible without rewriting history.
ALTER TABLE "synthetic_case_audit_event"
    DROP CONSTRAINT "synthetic_case_audit_reference_required_check";

ALTER TABLE "synthetic_case_audit_event"
    ADD CONSTRAINT "synthetic_case_audit_typed_reference_check"
        CHECK (
            ("action" = 'SUBJECT_ASSOCIATED'
                AND "reference_key" LIKE 'synthetic:%'
                AND "reference_type" IN ('CONTENT', 'INTERACTION', 'BEHAVIOR', 'INDIVIDUAL_ACTOR', 'COLLECTIVE_ENTITY')
                AND "reference_revision" LIKE 'synthetic:%')
            OR ("action" = 'SOURCE_REFERENCE_ASSOCIATED'
                AND "reference_key" LIKE 'synthetic:%'
                AND "reference_type" LIKE 'synthetic:%'
                AND "reference_revision" LIKE 'synthetic:%')
            OR ("action" = 'CASE_ASSIGNED'
                AND "reference_key" LIKE 'synthetic:%'
                AND "reference_type" = 'ASSIGNEE'
                AND "reference_revision" IS NULL)
            OR ("action" = 'EVIDENCE_REFERENCE_ADDED'
                AND "reference_key" LIKE 'synthetic:%'
                AND "reference_type" = 'SOURCE_RECORD_REF'
                AND "reference_revision" LIKE 'synthetic:%')
            OR ("action" NOT IN ('SUBJECT_ASSOCIATED', 'SOURCE_REFERENCE_ASSOCIATED', 'CASE_ASSIGNED', 'EVIDENCE_REFERENCE_ADDED')
                AND "reference_key" IS NULL
                AND "reference_type" IS NULL
                AND "reference_revision" IS NULL)
        )
        NOT VALID;
