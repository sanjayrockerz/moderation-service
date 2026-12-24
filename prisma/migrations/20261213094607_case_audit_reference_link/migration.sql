-- AlterEnum
ALTER TYPE "CaseAuditAction" ADD VALUE 'CASE_CREATE_REPLAY';

-- AlterTable
ALTER TABLE "synthetic_case_audit_event" ADD COLUMN     "reference_key" VARCHAR(128);

ALTER TABLE "synthetic_case_audit_event"
    ADD CONSTRAINT "synthetic_case_audit_reference_link_check"
        CHECK (("action" IN ('SUBJECT_ASSOCIATED', 'SOURCE_REFERENCE_ASSOCIATED', 'CASE_ASSIGNED', 'EVIDENCE_REFERENCE_ADDED')
                AND "reference_key" LIKE 'synthetic:%')
            OR ("action" NOT IN ('SUBJECT_ASSOCIATED', 'SOURCE_REFERENCE_ASSOCIATED', 'CASE_ASSIGNED', 'EVIDENCE_REFERENCE_ADDED')
                AND "reference_key" IS NULL));
