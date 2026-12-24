-- Metadata-only access auditing. Existing records and policy remain unchanged.
ALTER TYPE "CaseAction" ADD VALUE 'READ_EVIDENCE_REFERENCE';
ALTER TYPE "CaseAuditAction" ADD VALUE 'EVIDENCE_REFERENCES_READ';
