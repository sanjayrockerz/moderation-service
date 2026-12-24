-- Existing synthetic inbox entries have no recorded submitting principal.
-- Leave them unbound for explicit reconciliation; never infer an identity.
ALTER TABLE "synthetic_local_source_inbox" ADD COLUMN "submitter_ref" VARCHAR(128);
ALTER TABLE "synthetic_local_source_inbox" ADD CONSTRAINT "local_inbox_submitter_check"
  CHECK ("submitter_ref" IS NULL OR "submitter_ref" ~ '^synthetic:actor:[a-z0-9][a-z0-9-]{0,80}$');
