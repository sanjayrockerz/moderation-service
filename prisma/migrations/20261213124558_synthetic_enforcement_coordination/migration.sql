-- CreateEnum
CREATE TYPE "SyntheticEnforcementDomain" AS ENUM ('CHAT_TEST', 'COMMUNITY_TEST');

-- CreateEnum
CREATE TYPE "SyntheticEnforcementAction" AS ENUM ('RECORD_CHAT_REVIEW_MARKER', 'RECORD_COMMUNITY_REVIEW_MARKER');

-- CreateEnum
CREATE TYPE "SyntheticEnforcementScope" AS ENUM ('MESSAGE_REFERENCE', 'ENTITY_REFERENCE');

-- CreateEnum
CREATE TYPE "SyntheticEnforcementStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'PARTIALLY_APPLIED', 'APPLIED', 'FAILED', 'STALE', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "SyntheticEnforcementReceiptOutcome" AS ENUM ('PARTIALLY_APPLIED', 'APPLIED', 'FAILED', 'STALE');

-- CreateEnum
CREATE TYPE "SyntheticEnforcementAuditAction" AS ENUM ('OPERATION_CREATED', 'OPERATION_CREATE_REPLAY', 'OPERATION_READ', 'ATTEMPT_STARTED', 'RECEIPT_RECORDED', 'RECEIPT_IGNORED', 'RETRY_SCHEDULED', 'RECONCILIATION_REQUESTED', 'OPERATION_SUPERSEDED', 'AUTHORIZATION_DENIED');

-- CreateEnum
CREATE TYPE "SyntheticEnforcementRequestedAction" AS ENUM ('ISSUE_OPERATION', 'READ_OPERATION', 'EXECUTE_OPERATION', 'RECEIVE_ADAPTER_RECEIPT', 'SCHEDULE_RETRY', 'RECONCILE_OPERATION', 'SUPERSEDE_OPERATION', 'READ_METRICS');

-- CreateTable
CREATE TABLE "synthetic_enforcement_operation" (
    "id" UUID NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "domain" "SyntheticEnforcementDomain" NOT NULL,
    "action" "SyntheticEnforcementAction" NOT NULL,
    "scope" "SyntheticEnforcementScope" NOT NULL,
    "target_reference" VARCHAR(128) NOT NULL,
    "decision_reference" VARCHAR(128) NOT NULL,
    "policy_version_reference" VARCHAR(128) NOT NULL,
    "expected_generation" INTEGER NOT NULL,
    "status" "SyntheticEnforcementStatus" NOT NULL DEFAULT 'PENDING',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "retry_at" TIMESTAMPTZ(6),
    "superseded_by_key" VARCHAR(128),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "synthetic_only" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "synthetic_enforcement_operation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synthetic_enforcement_receipt" (
    "id" UUID NOT NULL,
    "operation_id" UUID NOT NULL,
    "receipt_key" VARCHAR(128) NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "adapter_domain" "SyntheticEnforcementDomain" NOT NULL,
    "outcome" "SyntheticEnforcementReceiptOutcome" NOT NULL,
    "observed_generation" INTEGER,
    "effect_reference" VARCHAR(128),
    "state_applied" BOOLEAN NOT NULL DEFAULT false,
    "synthetic_only" BOOLEAN NOT NULL DEFAULT true,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "synthetic_enforcement_receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "synthetic_enforcement_audit" (
    "id" UUID NOT NULL,
    "operation_id" UUID,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "action" "SyntheticEnforcementAuditAction" NOT NULL,
    "attempted_action" "SyntheticEnforcementRequestedAction",
    "actor_reference" VARCHAR(128),
    "receipt_key" VARCHAR(128),
    "outcome" "CaseAuditOutcome" NOT NULL,
    "synthetic_only" BOOLEAN NOT NULL DEFAULT true,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "synthetic_enforcement_audit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "synthetic_enforcement_operation_idempotency_key_key" ON "synthetic_enforcement_operation"("idempotency_key");

-- CreateIndex
CREATE INDEX "synthetic_enforcement_operation_status_created_at_idx" ON "synthetic_enforcement_operation"("status", "created_at");

-- CreateIndex
CREATE INDEX "synthetic_enforcement_operation_status_retry_at_idx" ON "synthetic_enforcement_operation"("status", "retry_at");

-- CreateIndex
CREATE UNIQUE INDEX "synthetic_enforcement_receipt_receipt_key_key" ON "synthetic_enforcement_receipt"("receipt_key");

-- CreateIndex
CREATE INDEX "synthetic_enforcement_receipt_operation_id_recorded_at_idx" ON "synthetic_enforcement_receipt"("operation_id", "recorded_at");

-- CreateIndex
CREATE UNIQUE INDEX "synthetic_enforcement_receipt_operation_id_attempt_number_r_key" ON "synthetic_enforcement_receipt"("operation_id", "attempt_number", "receipt_key");

-- CreateIndex
CREATE INDEX "synthetic_enforcement_audit_idempotency_key_occurred_at_idx" ON "synthetic_enforcement_audit"("idempotency_key", "occurred_at");

-- CreateIndex
CREATE INDEX "synthetic_enforcement_audit_operation_id_occurred_at_idx" ON "synthetic_enforcement_audit"("operation_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "synthetic_enforcement_receipt" ADD CONSTRAINT "synthetic_enforcement_receipt_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "synthetic_enforcement_operation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "synthetic_enforcement_audit" ADD CONSTRAINT "synthetic_enforcement_audit_operation_id_fkey" FOREIGN KEY ("operation_id") REFERENCES "synthetic_enforcement_operation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE synthetic_enforcement_operation
  ADD CONSTRAINT enforcement_operation_synthetic_guard CHECK (
    synthetic_only AND idempotency_key LIKE 'synthetic:enforcement:%'
    AND target_reference LIKE 'synthetic:%'
    AND decision_reference LIKE 'synthetic:%'
    AND policy_version_reference LIKE 'synthetic:%'
    AND expected_generation > 0 AND attempt_count >= 0 AND revision > 0
    AND ((domain = 'CHAT_TEST' AND action = 'RECORD_CHAT_REVIEW_MARKER' AND scope = 'MESSAGE_REFERENCE')
      OR (domain = 'COMMUNITY_TEST' AND action = 'RECORD_COMMUNITY_REVIEW_MARKER' AND scope = 'ENTITY_REFERENCE'))
    AND (superseded_by_key IS NULL OR superseded_by_key LIKE 'synthetic:enforcement:%')
  );

ALTER TABLE synthetic_enforcement_receipt
  ADD CONSTRAINT enforcement_receipt_synthetic_guard CHECK (
    synthetic_only AND receipt_key LIKE 'synthetic:receipt:%'
    AND attempt_number > 0 AND (observed_generation IS NULL OR observed_generation > 0)
    AND (effect_reference IS NULL OR effect_reference LIKE 'synthetic:%')
    AND (outcome <> 'APPLIED' OR (observed_generation IS NOT NULL AND effect_reference IS NOT NULL))
    AND (outcome <> 'STALE' OR observed_generation IS NOT NULL)
    AND (NOT state_applied OR outcome IN ('PARTIALLY_APPLIED', 'APPLIED', 'FAILED', 'STALE'))
  );

ALTER TABLE synthetic_enforcement_audit
  ADD CONSTRAINT enforcement_audit_synthetic_guard CHECK (
    synthetic_only AND idempotency_key LIKE 'synthetic:enforcement:%'
    AND (actor_reference IS NULL OR actor_reference LIKE 'synthetic:%')
    AND (receipt_key IS NULL OR receipt_key LIKE 'synthetic:receipt:%')
    AND ((action = 'AUTHORIZATION_DENIED' AND outcome = 'DENIED' AND attempted_action IS NOT NULL AND actor_reference IS NULL)
      OR (action <> 'AUTHORIZATION_DENIED' AND outcome = 'ALLOWED' AND attempted_action IS NULL AND actor_reference LIKE 'synthetic:%'))
  );

CREATE FUNCTION reject_enforcement_append_only_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'synthetic enforcement history is append-only'; END; $$;
CREATE TRIGGER synthetic_enforcement_receipt_immutable
  BEFORE UPDATE OR DELETE ON synthetic_enforcement_receipt
  FOR EACH ROW EXECUTE FUNCTION reject_enforcement_append_only_change();
CREATE TRIGGER synthetic_enforcement_audit_immutable
  BEFORE UPDATE OR DELETE ON synthetic_enforcement_audit
  FOR EACH ROW EXECUTE FUNCTION reject_enforcement_append_only_change();

CREATE FUNCTION guard_synthetic_enforcement_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE op synthetic_enforcement_operation%ROWTYPE;
BEGIN
  SELECT * INTO STRICT op FROM synthetic_enforcement_operation WHERE id = NEW.operation_id FOR UPDATE;
  IF NEW.adapter_domain <> op.domain OR NEW.attempt_number > op.attempt_count THEN
    RAISE EXCEPTION 'receipt domain or attempt does not match operation';
  END IF;
  IF NEW.state_applied AND (NEW.attempt_number <> op.attempt_count OR op.status NOT IN ('IN_PROGRESS', 'FAILED')) THEN
    RAISE EXCEPTION 'receipt cannot be applied to operation state';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER synthetic_enforcement_receipt_guard
  BEFORE INSERT ON synthetic_enforcement_receipt
  FOR EACH ROW EXECUTE FUNCTION guard_synthetic_enforcement_receipt();

CREATE FUNCTION guard_synthetic_enforcement_operation_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.idempotency_key <> OLD.idempotency_key OR NEW.domain <> OLD.domain OR NEW.action <> OLD.action
    OR NEW.scope <> OLD.scope OR NEW.target_reference <> OLD.target_reference
    OR NEW.decision_reference <> OLD.decision_reference OR NEW.policy_version_reference <> OLD.policy_version_reference
    OR NEW.expected_generation <> OLD.expected_generation OR NOT NEW.synthetic_only
    OR NEW.created_at <> OLD.created_at OR NEW.attempt_count < OLD.attempt_count
    OR NEW.revision <> OLD.revision + 1 THEN
    RAISE EXCEPTION 'operation identity is immutable and revisions advance by one';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'PENDING' AND NEW.status IN ('IN_PROGRESS', 'STALE', 'SUPERSEDED')) OR
    (OLD.status = 'IN_PROGRESS' AND NEW.status IN ('PARTIALLY_APPLIED', 'APPLIED', 'FAILED', 'STALE')) OR
    (OLD.status IN ('PARTIALLY_APPLIED', 'FAILED') AND NEW.status IN ('IN_PROGRESS', 'PARTIALLY_APPLIED', 'APPLIED', 'FAILED', 'STALE', 'SUPERSEDED'))
  ) THEN RAISE EXCEPTION 'invalid synthetic enforcement status transition'; END IF;
  IF NEW.status IN ('APPLIED', 'STALE') AND NEW.status <> OLD.status AND NOT EXISTS (
    SELECT 1 FROM synthetic_enforcement_receipt r
    WHERE r.operation_id = NEW.id AND r.state_applied
      AND ((NEW.status = 'APPLIED' AND r.outcome = 'APPLIED') OR (NEW.status = 'STALE' AND r.outcome = 'STALE'))
  ) THEN RAISE EXCEPTION 'operation terminal status requires a matching state-applied receipt'; END IF;
  IF NEW.status = 'SUPERSEDED' AND (NEW.attempt_count <> 0 OR NEW.superseded_by_key IS NULL) THEN
    RAISE EXCEPTION 'only unattempted operations may be superseded';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER synthetic_enforcement_operation_update_guard
  BEFORE UPDATE ON synthetic_enforcement_operation
  FOR EACH ROW EXECUTE FUNCTION guard_synthetic_enforcement_operation_update();
CREATE TRIGGER synthetic_enforcement_operation_no_delete
  BEFORE DELETE ON synthetic_enforcement_operation
  FOR EACH ROW EXECUTE FUNCTION reject_enforcement_append_only_change();
