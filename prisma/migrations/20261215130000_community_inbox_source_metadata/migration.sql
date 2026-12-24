ALTER TABLE "synthetic_community_report_inbox"
  ADD COLUMN "source_service" VARCHAR(64),
  ADD COLUMN "source_event_type" VARCHAR(64),
  ADD COLUMN "source_version" VARCHAR(16),
  ADD COLUMN "occurred_at" TIMESTAMPTZ(6);

ALTER TABLE "synthetic_community_report_inbox"
  ADD CONSTRAINT "synthetic_community_report_inbox_source_metadata_check"
  CHECK (
    ("source_service" IS NULL AND "source_event_type" IS NULL AND "source_version" IS NULL AND "occurred_at" IS NULL)
    OR
    ("source_service" = 'community-service'
      AND "source_event_type" = 'community.report.submitted'
      AND "source_version" = '1.0'
      AND "occurred_at" IS NOT NULL)
  );
