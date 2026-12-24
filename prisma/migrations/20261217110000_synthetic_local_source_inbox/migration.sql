CREATE TABLE "synthetic_local_source_inbox" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "source" VARCHAR(40) NOT NULL,
  "report_ref" VARCHAR(128) NOT NULL,
  "scope_ref" VARCHAR(128) NOT NULL,
  "message_ref" VARCHAR(128) NOT NULL,
  "source_revision" VARCHAR(128) NOT NULL,
  "fingerprint" CHAR(64) NOT NULL,
  "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  "attempt" INTEGER NOT NULL DEFAULT 0,
  "lease_until" TIMESTAMPTZ(6),
  "retry_at" TIMESTAMPTZ(6),
  "case_key" VARCHAR(128),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "synthetic_local_source_inbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "local_inbox_source_check" CHECK ("source" IN ('anonymous-chat','normal-dm','normal-group-chat','community-messaging')),
  CONSTRAINT "local_inbox_status_check" CHECK ("status" IN ('PENDING','ACCEPTED','TERMINAL_FAILURE')),
  CONSTRAINT "local_inbox_attempt_check" CHECK ("attempt" BETWEEN 0 AND 5),
  CONSTRAINT "local_inbox_case_check" CHECK (("status" = 'ACCEPTED') = ("case_key" IS NOT NULL))
);
CREATE UNIQUE INDEX "local_inbox_source_report_key" ON "synthetic_local_source_inbox" ("source","report_ref");
CREATE INDEX "local_inbox_retry_idx" ON "synthetic_local_source_inbox" ("status","retry_at");
CREATE TABLE "synthetic_local_source_inbox_event" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "inbox_id" UUID NOT NULL REFERENCES "synthetic_local_source_inbox"("id") ON DELETE RESTRICT,
  "attempt" INTEGER NOT NULL,
  "event_type" VARCHAR(24) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "synthetic_local_source_inbox_event_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "local_inbox_event_idx" ON "synthetic_local_source_inbox_event" ("inbox_id","created_at");
CREATE FUNCTION reject_local_inbox_event_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'local inbox events are append only';
END;
$$;
CREATE TRIGGER local_inbox_event_immutable BEFORE UPDATE OR DELETE ON "synthetic_local_source_inbox_event"
FOR EACH ROW EXECUTE FUNCTION reject_local_inbox_event_mutation();
CREATE TABLE "synthetic_transport_expectation" (
  "operation_ref" VARCHAR(128) PRIMARY KEY,
  "generation" INTEGER NOT NULL CHECK ("generation" > 0),
  "owner" VARCHAR(40) NOT NULL,
  "instances" TEXT[] NOT NULL CHECK (cardinality("instances") > 0)
);
CREATE TABLE "synthetic_transport_receipt" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "operation_ref" VARCHAR(128) NOT NULL REFERENCES "synthetic_transport_expectation"("operation_ref") ON DELETE RESTRICT,
  "generation" INTEGER NOT NULL CHECK ("generation" > 0),
  "instance_ref" VARCHAR(128) NOT NULL,
  "outcome" VARCHAR(24) NOT NULL CHECK ("outcome" IN ('DELIVERED','UNAVAILABLE')),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("operation_ref","generation","instance_ref")
);
CREATE TRIGGER transport_receipt_immutable BEFORE UPDATE OR DELETE ON "synthetic_transport_receipt"
FOR EACH ROW EXECUTE FUNCTION reject_local_inbox_event_mutation();
