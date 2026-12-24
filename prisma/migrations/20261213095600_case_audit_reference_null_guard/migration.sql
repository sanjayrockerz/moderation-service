-- SQL CHECK accepts UNKNOWN (NULL), so require the typed reference predicate to
-- be explicitly TRUE. Preserve older append-only test events created before
-- reference metadata was captured.
ALTER TABLE "synthetic_case_audit_event"
    DROP CONSTRAINT "synthetic_case_audit_typed_reference_check";

ALTER TABLE "synthetic_case_audit_event"
    ADD CONSTRAINT "synthetic_case_audit_typed_reference_strict_check"
        CHECK (COALESCE(
            ("action" = 'SUBJECT_ASSOCIATED'
                AND "reference_key" IS NOT NULL
                AND "reference_key" LIKE 'synthetic:%'
                AND "reference_type" IS NOT NULL
                AND "reference_type" IN ('CONTENT', 'INTERACTION', 'BEHAVIOR', 'INDIVIDUAL_ACTOR', 'COLLECTIVE_ENTITY')
                AND "reference_revision" IS NOT NULL
                AND "reference_revision" LIKE 'synthetic:%')
            OR ("action" = 'SOURCE_REFERENCE_ASSOCIATED'
                AND "reference_key" IS NOT NULL
                AND "reference_key" LIKE 'synthetic:%'
                AND "reference_type" IS NOT NULL
                AND "reference_type" LIKE 'synthetic:%'
                AND "reference_revision" IS NOT NULL
                AND "reference_revision" LIKE 'synthetic:%')
            OR ("action" = 'CASE_ASSIGNED'
                AND "reference_key" IS NOT NULL
                AND "reference_key" LIKE 'synthetic:%'
                AND "reference_type" = 'ASSIGNEE'
                AND "reference_revision" IS NULL)
            OR ("action" = 'EVIDENCE_REFERENCE_ADDED'
                AND "reference_key" IS NOT NULL
                AND "reference_key" LIKE 'synthetic:%'
                AND "reference_type" = 'SOURCE_RECORD_REF'
                AND "reference_revision" IS NOT NULL
                AND "reference_revision" LIKE 'synthetic:%')
            OR ("action" NOT IN ('SUBJECT_ASSOCIATED', 'SOURCE_REFERENCE_ASSOCIATED', 'CASE_ASSIGNED', 'EVIDENCE_REFERENCE_ADDED')
                AND "reference_key" IS NULL
                AND "reference_type" IS NULL
                AND "reference_revision" IS NULL),
            FALSE
        )) NOT VALID;
