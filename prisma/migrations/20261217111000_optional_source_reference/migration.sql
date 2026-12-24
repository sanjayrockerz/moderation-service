ALTER TABLE "synthetic_local_source_inbox" ALTER COLUMN "message_ref" DROP NOT NULL, ALTER COLUMN "source_revision" DROP NOT NULL;
ALTER TABLE "synthetic_transport_receipt" DROP CONSTRAINT "synthetic_transport_receipt_operation_ref_generation_instan_key";
ALTER TABLE "synthetic_transport_receipt" ADD CONSTRAINT "synthetic_transport_receipt_outcome_key" UNIQUE ("operation_ref", "generation", "instance_ref", "outcome");
