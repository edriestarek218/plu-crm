ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "requirements_json" jsonb DEFAULT '{}'::jsonb NOT NULL;-->statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "missing_fields_json" jsonb DEFAULT '[]'::jsonb NOT NULL;-->statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "extraction_status" text DEFAULT 'none' NOT NULL;-->statement-breakpoint
ALTER TABLE "tickets" ADD COLUMN IF NOT EXISTS "last_extraction_at" timestamp with time zone;-->statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_field_provenance" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "ticket_id" uuid NOT NULL,
  "field_key" text NOT NULL,
  "field_value" text DEFAULT '' NOT NULL,
  "source_kind" text DEFAULT 'ai' NOT NULL,
  "confirmed_by_human" boolean DEFAULT false NOT NULL,
  "message_id" uuid,
  "extraction_job_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);-->statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_field_provenance_unique" ON "ticket_field_provenance" ("ticket_id", "field_key");-->statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_field_provenance_ticket_idx" ON "ticket_field_provenance" ("organization_id", "ticket_id");-->statement-breakpoint
CREATE TABLE IF NOT EXISTS "ticket_extraction_jobs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "conversation_id" uuid NOT NULL,
  "ticket_id" uuid,
  "message_id" uuid NOT NULL,
  "external_message_ref" text DEFAULT '' NOT NULL,
  "adapter_key" text DEFAULT 'fake' NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "request_fingerprint" text NOT NULL,
  "extracted_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "missing_fields_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "error_text" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "completed_at" timestamp with time zone
);-->statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "ticket_extraction_jobs_fingerprint" ON "ticket_extraction_jobs" ("organization_id", "request_fingerprint");-->statement-breakpoint
CREATE INDEX IF NOT EXISTS "ticket_extraction_jobs_conversation_idx" ON "ticket_extraction_jobs" ("organization_id", "conversation_id", "created_at");-->statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "ticket_field_provenance" ADD CONSTRAINT "ticket_field_provenance_ticket_org_fk"
    FOREIGN KEY ("ticket_id", "organization_id") REFERENCES "tickets" ("id", "organization_id");
EXCEPTION WHEN duplicate_object THEN NULL; END $$;-->statement-breakpoint
DO $$ BEGIN
  ALTER TABLE "ticket_extraction_jobs" ADD CONSTRAINT "ticket_extraction_jobs_conversation_org_fk"
    FOREIGN KEY ("conversation_id", "organization_id") REFERENCES "conversations" ("id", "organization_id");
EXCEPTION WHEN duplicate_object THEN NULL; END $$;-->statement-breakpoint
ALTER TABLE "ticket_field_provenance" ENABLE ROW LEVEL SECURITY;-->statement-breakpoint
ALTER TABLE "ticket_field_provenance" FORCE ROW LEVEL SECURITY;-->statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "ticket_field_provenance";-->statement-breakpoint
CREATE POLICY tenant_isolation ON "ticket_field_provenance" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());-->statement-breakpoint
ALTER TABLE "ticket_extraction_jobs" ENABLE ROW LEVEL SECURITY;-->statement-breakpoint
ALTER TABLE "ticket_extraction_jobs" FORCE ROW LEVEL SECURITY;-->statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "ticket_extraction_jobs";-->statement-breakpoint
CREATE POLICY tenant_isolation ON "ticket_extraction_jobs" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());-->statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "ticket_field_provenance", "ticket_extraction_jobs" TO plu_app;
