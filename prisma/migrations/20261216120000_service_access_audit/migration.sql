CREATE TABLE "service_access_audit" (
  "id" UUID NOT NULL,
  "request_id" UUID NOT NULL,
  "service_ref" VARCHAR(80),
  "operation" VARCHAR(64) NOT NULL,
  "source" VARCHAR(64) NOT NULL,
  "outcome" VARCHAR(32) NOT NULL,
  "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "service_access_audit_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "service_access_audit_outcome_check" CHECK ("outcome" IN ('UNAUTHENTICATED', 'DENIED', 'ALLOWED'))
);
-- Older decisions have no asserted case linkage.
ALTER TABLE "synthetic_decision_record" ADD COLUMN "case_key" VARCHAR(128);
ALTER TABLE "synthetic_decision_record" ADD COLUMN "case_revision" INTEGER;
ALTER TABLE "synthetic_decision_record" ADD CONSTRAINT "synthetic_decision_case_revision_check"
  CHECK (("case_key" IS NULL AND "case_revision" IS NULL) OR
         ("case_key" IS NOT NULL AND "case_revision" IS NOT NULL AND "case_revision" > 0));
ALTER TABLE "synthetic_decision_record" ADD CONSTRAINT "synthetic_decision_case_fkey"
  FOREIGN KEY ("case_key") REFERENCES "synthetic_case"("case_key") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "service_access_audit_occurred_at_idx" ON "service_access_audit"("occurred_at");
CREATE FUNCTION reject_service_access_audit_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'service access audit is append only';
END;
$$;
CREATE TRIGGER "service_access_audit_immutable"
  BEFORE UPDATE OR DELETE ON "service_access_audit"
  FOR EACH ROW EXECUTE FUNCTION reject_service_access_audit_mutation();
