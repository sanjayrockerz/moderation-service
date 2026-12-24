-- Existing assessments retain their historical embedded findings. Do not
-- manufacture separate records for historical rows.
CREATE TABLE synthetic_finding_record (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id VARCHAR(128) NOT NULL REFERENCES synthetic_assessment_record(assessment_id) ON DELETE RESTRICT,
  ordinal INTEGER NOT NULL CHECK (ordinal BETWEEN 0 AND 31),
  category_id VARCHAR(128) NOT NULL CHECK (category_id LIKE 'synthetic:%'),
  outcome VARCHAR(16) NOT NULL CHECK (outcome IN ('PRESENT','ABSENT','INDETERMINATE')),
  source_ref VARCHAR(128) NOT NULL CHECK (source_ref LIKE 'synthetic:%'),
  source_revision VARCHAR(128) NOT NULL CHECK (source_revision LIKE 'synthetic:%'),
  synthetic_only BOOLEAN NOT NULL DEFAULT TRUE CHECK (synthetic_only),
  UNIQUE (assessment_id, ordinal)
);
CREATE TRIGGER synthetic_finding_record_immutable BEFORE UPDATE OR DELETE ON synthetic_finding_record
  FOR EACH ROW EXECUTE FUNCTION reject_synthetic_decision_mutation();
