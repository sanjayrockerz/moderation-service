CREATE TABLE "anonymous_chat_source_report" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "report_id" UUID NOT NULL, "room_ref" UUID NOT NULL,
  "message_refs" UUID[] NOT NULL, "category" VARCHAR(32) NOT NULL, "source_revision" INTEGER NOT NULL,
  "source_service_ref" VARCHAR(128) NOT NULL, "case_id" UUID NOT NULL, "fingerprint" CHAR(64) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "anonymous_chat_source_report_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "anonymous_chat_source_report_report_id_key" ON "anonymous_chat_source_report"("report_id");
CREATE UNIQUE INDEX "anonymous_chat_source_report_case_id_key" ON "anonymous_chat_source_report"("case_id");
CREATE TABLE "anonymous_chat_finding" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "report_id" UUID NOT NULL, "revision" INTEGER NOT NULL,
  "outcome" VARCHAR(24) NOT NULL, "policy_ref" UUID NOT NULL, "reviewer_ref" VARCHAR(128) NOT NULL,
  "responsible_party" VARCHAR(32), "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "anonymous_chat_finding_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "anonymous_chat_finding_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "anonymous_chat_source_report"("report_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "anonymous_chat_finding_report_id_revision_key" ON "anonymous_chat_finding"("report_id", "revision");
CREATE TABLE "anonymous_chat_appeal_revision" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "report_id" UUID NOT NULL, "appeal_id" UUID NOT NULL,
  "expected_decision_revision" INTEGER NOT NULL, "correction" VARCHAR(16) NOT NULL,
  "replacement_finding_id" UUID, "reviewer_ref" VARCHAR(128) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "anonymous_chat_appeal_revision_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "anonymous_chat_appeal_revision_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "anonymous_chat_source_report"("report_id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "anonymous_chat_appeal_revision_report_id_appeal_id_key" ON "anonymous_chat_appeal_revision"("report_id", "appeal_id");
