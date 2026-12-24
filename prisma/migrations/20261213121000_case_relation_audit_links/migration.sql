-- Relation audit events identify the target synthetic case and the local
-- relationship kind. Keep historical events intact while enforcing new rows.
ALTER TABLE "synthetic_case_audit_event"
    DROP CONSTRAINT "synthetic_case_audit_typed_reference_strict_check";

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
            OR ((("action" = 'CASE_DUPLICATE_LINKED' AND "reference_type" = 'DUPLICATE_OF')
                OR ("action" = 'CASE_RELATED_LINKED' AND "reference_type" = 'RELATED_TO'))
                AND "reference_key" IS NOT NULL
                AND "reference_key" LIKE 'synthetic:case:%'
                AND "reference_revision" IS NULL)
            OR ("action" NOT IN ('SUBJECT_ASSOCIATED', 'SOURCE_REFERENCE_ASSOCIATED', 'CASE_ASSIGNED', 'EVIDENCE_REFERENCE_ADDED', 'CASE_DUPLICATE_LINKED', 'CASE_RELATED_LINKED')
                AND "reference_key" IS NULL
                AND "reference_type" IS NULL
                AND "reference_revision" IS NULL),
            FALSE
        )) NOT VALID;
