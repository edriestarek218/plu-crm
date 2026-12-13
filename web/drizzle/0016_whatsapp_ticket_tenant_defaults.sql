ALTER TABLE "ticket_extraction_jobs" ALTER COLUMN "organization_id" SET DEFAULT app_current_org();-->statement-breakpoint
ALTER TABLE "ticket_field_provenance" ALTER COLUMN "organization_id" SET DEFAULT app_current_org();
