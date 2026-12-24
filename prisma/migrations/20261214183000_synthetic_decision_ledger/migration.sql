CREATE TYPE "SyntheticDecisionAuditType" AS ENUM (
    'CONTEXT_ACCESS_RECORDED',
    'DECISION_RECORDED',
    'DECISION_REPLAYED',
    'IDEMPOTENCY_CONFLICT',
    'DECISION_SUPERSEDED'
);

CREATE TABLE "synthetic_decision_record" (
    "id" UUID NOT NULL,
    "decision_id" VARCHAR(128) NOT NULL,
    "request_ref" VARCHAR(128) NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "caller_ref" VARCHAR(128) NOT NULL,
    "subject_ref" VARCHAR(128) NOT NULL,
    "subject_revision" VARCHAR(128) NOT NULL,
    "source_ref" VARCHAR(128) NOT NULL,
    "source_revision" VARCHAR(128) NOT NULL,
    "assessment_id" VARCHAR(128) NOT NULL,
    "policy_id" VARCHAR(128) NOT NULL,
    "policy_version" INTEGER NOT NULL,
    "policy_bindings" JSONB NOT NULL,
    "policy_snapshot_fingerprint" VARCHAR(128) NOT NULL,
    "context_status" VARCHAR(32) NOT NULL,
    "evidence_integrity" JSONB NOT NULL,
    "outcome" VARCHAR(48) NOT NULL,
    "evaluation" JSONB NOT NULL,
    "request_fingerprint" VARCHAR(64) NOT NULL,
    "supersedes_decision_id" VARCHAR(128),
    "synthetic_only" BOOLEAN NOT NULL DEFAULT TRUE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "synthetic_decision_record_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "synthetic_decision_record_decision_id_key" UNIQUE ("decision_id"),
    CONSTRAINT "synthetic_decision_synthetic_only_check" CHECK ("synthetic_only" = TRUE),
    CONSTRAINT "synthetic_decision_references_check" CHECK (
        "decision_id" LIKE 'synthetic:%' AND "request_ref" LIKE 'synthetic:%' AND
        "idempotency_key" LIKE 'synthetic:%' AND "caller_ref" LIKE 'synthetic:%' AND
        "subject_ref" LIKE 'synthetic:%' AND "subject_revision" LIKE 'synthetic:%' AND
        "source_ref" LIKE 'synthetic:%' AND "source_revision" LIKE 'synthetic:%' AND
        "assessment_id" LIKE 'synthetic:%' AND "policy_id" LIKE 'synthetic:%' AND
        "policy_snapshot_fingerprint" LIKE 'synthetic:%' AND
        ("supersedes_decision_id" IS NULL OR "supersedes_decision_id" LIKE 'synthetic:%')
    ),
    CONSTRAINT "synthetic_decision_policy_version_check" CHECK ("policy_version" > 0),
    CONSTRAINT "synthetic_decision_json_size_check" CHECK (
        octet_length("evaluation"::text) <= 32768 AND
        octet_length("policy_bindings"::text) <= 8192 AND
        octet_length("evidence_integrity"::text) <= 8192
    ),
    CONSTRAINT "synthetic_decision_no_self_supersede_check" CHECK (
        "supersedes_decision_id" IS NULL OR "supersedes_decision_id" <> "decision_id"
    )
);

CREATE TABLE "synthetic_assessment_record" (
    "id" UUID NOT NULL,
    "assessment_id" VARCHAR(128) NOT NULL,
    "decision_id" VARCHAR(128) NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "finding_count" INTEGER NOT NULL,
    "finding_outcomes" JSONB NOT NULL,
    "provider_ref" VARCHAR(128) NOT NULL,
    "provider_version" VARCHAR(32) NOT NULL,
    "rule_version" VARCHAR(128) NOT NULL,
    "completeness" VARCHAR(16) NOT NULL,
    "uncertainty" VARCHAR(16) NOT NULL,
    "source_ref" VARCHAR(128) NOT NULL,
    "source_revision" VARCHAR(128) NOT NULL,
    "synthetic_only" BOOLEAN NOT NULL DEFAULT TRUE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "synthetic_assessment_record_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "synthetic_assessment_decision_unique" UNIQUE ("decision_id"),
    CONSTRAINT "synthetic_assessment_id_unique" UNIQUE ("assessment_id"),
    CONSTRAINT "synthetic_assessment_synthetic_only_check" CHECK ("synthetic_only" = TRUE),
    CONSTRAINT "synthetic_assessment_reference_check" CHECK (
        "assessment_id" LIKE 'synthetic:%' AND "decision_id" LIKE 'synthetic:%' AND
        "provider_ref" LIKE 'synthetic:%' AND "rule_version" LIKE 'synthetic:%' AND
        "source_ref" LIKE 'synthetic:%' AND "source_revision" LIKE 'synthetic:%'
    ),
    CONSTRAINT "synthetic_assessment_bounds_check" CHECK (
        "finding_count" BETWEEN 0 AND 32 AND
        octet_length("finding_outcomes"::text) <= 4096
    ),
    CONSTRAINT "synthetic_assessment_decision_fkey" FOREIGN KEY ("decision_id")
        REFERENCES "synthetic_decision_record"("decision_id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "synthetic_decision_audit_event" (
    "id" UUID NOT NULL,
    "decision_record_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "event_type" "SyntheticDecisionAuditType" NOT NULL,
    "caller_ref" VARCHAR(128) NOT NULL,
    "request_ref" VARCHAR(128) NOT NULL,
    "decision_id" VARCHAR(128),
    "context_status" VARCHAR(32) NOT NULL,
    "fields_requested" JSONB NOT NULL,
    "outcome" VARCHAR(64) NOT NULL,
    "synthetic_only" BOOLEAN NOT NULL DEFAULT TRUE,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "synthetic_decision_audit_event_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "synthetic_decision_audit_sequence_unique" UNIQUE ("decision_record_id", "sequence"),
    CONSTRAINT "synthetic_decision_audit_synthetic_only_check" CHECK ("synthetic_only" = TRUE),
    CONSTRAINT "synthetic_decision_audit_reference_check" CHECK (
        "caller_ref" LIKE 'synthetic:%' AND "request_ref" LIKE 'synthetic:%' AND
        ("decision_id" IS NULL OR "decision_id" LIKE 'synthetic:%')
    ),
    CONSTRAINT "synthetic_decision_audit_fields_check" CHECK (
        jsonb_typeof("fields_requested") = 'array' AND
        jsonb_array_length("fields_requested") <= 16 AND
        octet_length("fields_requested"::text) <= 2048
    ),
    CONSTRAINT "synthetic_decision_audit_record_fkey" FOREIGN KEY ("decision_record_id")
        REFERENCES "synthetic_decision_record"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "synthetic_decision_request_unique"
    ON "synthetic_decision_record"("caller_ref", "subject_ref", "source_ref", "idempotency_key");
CREATE INDEX "synthetic_decision_history_idx"
    ON "synthetic_decision_record"("caller_ref", "subject_ref", "created_at");
CREATE INDEX "synthetic_decision_supersedes_idx"
    ON "synthetic_decision_record"("supersedes_decision_id");
CREATE INDEX "synthetic_decision_audit_history_idx"
    ON "synthetic_decision_audit_event"("decision_record_id", "occurred_at");

ALTER TABLE "synthetic_decision_record"
    ADD CONSTRAINT "synthetic_decision_supersedes_fkey"
    FOREIGN KEY ("supersedes_decision_id")
    REFERENCES "synthetic_decision_record"("decision_id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE FUNCTION reject_synthetic_decision_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER "synthetic_decision_record_immutable"
    BEFORE UPDATE OR DELETE ON "synthetic_decision_record"
    FOR EACH ROW EXECUTE FUNCTION reject_synthetic_decision_mutation();
CREATE TRIGGER "synthetic_assessment_record_immutable"
    BEFORE UPDATE OR DELETE ON "synthetic_assessment_record"
    FOR EACH ROW EXECUTE FUNCTION reject_synthetic_decision_mutation();
CREATE TRIGGER "synthetic_decision_audit_immutable"
    BEFORE UPDATE OR DELETE ON "synthetic_decision_audit_event"
    FOR EACH ROW EXECUTE FUNCTION reject_synthetic_decision_mutation();
