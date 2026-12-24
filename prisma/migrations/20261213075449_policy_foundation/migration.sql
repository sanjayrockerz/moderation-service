-- CreateEnum
CREATE TYPE "PolicyLayer" AS ENUM ('L0_PLATFORM', 'L1_CONTEXTUAL_PLATFORM', 'L2_DOMAIN_GOVERNANCE');

-- CreateEnum
CREATE TYPE "PolicyLifecycleStatus" AS ENUM ('DRAFT', 'ACTIVE', 'RETIRED');

-- CreateEnum
CREATE TYPE "PolicyAuditAction" AS ENUM ('POLICY_CREATED', 'VERSION_CREATED', 'STATUS_CHANGED');

-- CreateTable
CREATE TABLE "policy_definition" (
    "id" UUID NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "policy_definition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_version" (
    "id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "layer" "PolicyLayer" NOT NULL,
    "priority" INTEGER NOT NULL,
    "scope" JSONB NOT NULL,
    "document" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "policy_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_version_state" (
    "id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "policy_version_id" UUID NOT NULL,
    "status" "PolicyLifecycleStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "policy_version_state_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "policy_audit_event" (
    "id" UUID NOT NULL,
    "policy_id" UUID NOT NULL,
    "policy_version_id" UUID,
    "action" "PolicyAuditAction" NOT NULL,
    "actor_ref" VARCHAR(255) NOT NULL,
    "from_status" "PolicyLifecycleStatus",
    "to_status" "PolicyLifecycleStatus",
    "reason" VARCHAR(512),
    "correlation_id" VARCHAR(128),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "policy_audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "policy_definition_key_key" ON "policy_definition"("key");

-- CreateIndex
CREATE UNIQUE INDEX "policy_version_policy_id_version_key" ON "policy_version"("policy_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "policy_version_policy_id_id_key" ON "policy_version"("policy_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "policy_version_state_policy_version_id_key" ON "policy_version_state"("policy_version_id");

-- CreateIndex
CREATE INDEX "policy_version_state_policy_id_status_idx" ON "policy_version_state"("policy_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "policy_version_state_policy_id_policy_version_id_key" ON "policy_version_state"("policy_id", "policy_version_id");

-- CreateIndex
CREATE INDEX "policy_audit_event_policy_id_created_at_idx" ON "policy_audit_event"("policy_id", "created_at");

-- CreateIndex
CREATE INDEX "policy_audit_event_policy_version_id_created_at_idx" ON "policy_audit_event"("policy_version_id", "created_at");

-- AddForeignKey
ALTER TABLE "policy_version" ADD CONSTRAINT "policy_version_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_version_state" ADD CONSTRAINT "policy_version_state_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_version_state" ADD CONSTRAINT "policy_version_state_policy_id_policy_version_id_fkey" FOREIGN KEY ("policy_id", "policy_version_id") REFERENCES "policy_version"("policy_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_audit_event" ADD CONSTRAINT "policy_audit_event_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "policy_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "policy_audit_event" ADD CONSTRAINT "policy_audit_event_policy_id_policy_version_id_fkey" FOREIGN KEY ("policy_id", "policy_version_id") REFERENCES "policy_version"("policy_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- A policy may have at most one active version. Lifecycle writes are separately gated in the application.
CREATE UNIQUE INDEX "policy_version_state_one_active_per_policy_key"
    ON "policy_version_state" ("policy_id") WHERE "status" = 'ACTIVE';

CREATE FUNCTION reject_immutable_policy_row_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$;

CREATE TRIGGER "policy_definition_immutable"
    BEFORE UPDATE OR DELETE ON "policy_definition"
    FOR EACH ROW EXECUTE FUNCTION reject_immutable_policy_row_mutation();
CREATE TRIGGER "policy_version_immutable"
    BEFORE UPDATE OR DELETE ON "policy_version"
    FOR EACH ROW EXECUTE FUNCTION reject_immutable_policy_row_mutation();
CREATE TRIGGER "policy_audit_event_immutable"
    BEFORE UPDATE OR DELETE ON "policy_audit_event"
    FOR EACH ROW EXECUTE FUNCTION reject_immutable_policy_row_mutation();

CREATE FUNCTION guard_policy_version_state_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'policy_version_state rows cannot be deleted' USING ERRCODE = '55000';
    END IF;
    IF NEW."policy_id" <> OLD."policy_id" OR NEW."policy_version_id" <> OLD."policy_version_id" THEN
        RAISE EXCEPTION 'policy_version_state identity is immutable' USING ERRCODE = '55000';
    END IF;
    IF NEW."revision" <> OLD."revision" + 1 THEN
        RAISE EXCEPTION 'policy_version_state revision must increment by one' USING ERRCODE = '55000';
    END IF;
    IF NOT ((OLD."status" = 'DRAFT' AND NEW."status" IN ('ACTIVE', 'RETIRED'))
        OR (OLD."status" = 'ACTIVE' AND NEW."status" = 'RETIRED')) THEN
        RAISE EXCEPTION 'policy lifecycle transition % -> % is not allowed', OLD."status", NEW."status" USING ERRCODE = '55000';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "policy_version_state_transition_guard"
    BEFORE UPDATE OR DELETE ON "policy_version_state"
    FOR EACH ROW EXECUTE FUNCTION guard_policy_version_state_transition();
