-- Existing synthetic Phase 2 audit rows predate reference-key recording. Preserve
-- those rows, while enforcing linkage for every new associated-reference event.
-- PostgreSQL enforces NOT VALID CHECK constraints on new/updated rows without
-- rejecting pre-existing append-only synthetic audit history.
ALTER TABLE "synthetic_case_audit_event"
    DROP CONSTRAINT "synthetic_case_audit_reference_link_check";

ALTER TABLE "synthetic_case_audit_event"
    ADD CONSTRAINT "synthetic_case_audit_reference_required_check"
        CHECK (("action" IN ('SUBJECT_ASSOCIATED', 'SOURCE_REFERENCE_ASSOCIATED', 'CASE_ASSIGNED', 'EVIDENCE_REFERENCE_ADDED')
                AND "reference_key" IS NOT NULL
                AND "reference_key" LIKE 'synthetic:%')
            OR ("action" NOT IN ('SUBJECT_ASSOCIATED', 'SOURCE_REFERENCE_ASSOCIATED', 'CASE_ASSIGNED', 'EVIDENCE_REFERENCE_ADDED')
                AND "reference_key" IS NULL))
        NOT VALID;
