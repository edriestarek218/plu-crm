CREATE TABLE "exchange_profiles" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "dataset_key" text NOT NULL,
  "name" text NOT NULL,
  "source_label" text DEFAULT '' NOT NULL,
  "file_format" text NOT NULL,
  "header_row" integer DEFAULT 1 NOT NULL,
  "worksheet" text DEFAULT '' NOT NULL,
  "identity_fields" jsonb DEFAULT '["department","invoice_number"]'::jsonb NOT NULL,
  "defaults" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "import_mode" text DEFAULT 'upsert' NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exchange_profile_fields" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "profile_id" uuid NOT NULL,
  "version" integer NOT NULL,
  "source_header" text NOT NULL,
  "field_key" text NOT NULL,
  "required" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exchange_profile_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "profile_id" uuid NOT NULL,
  "version" integer NOT NULL,
  "actor_id" uuid,
  "action" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exchange_jobs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "dataset_key" text NOT NULL,
  "profile_id" uuid,
  "profile_version" integer,
  "actor_id" uuid,
  "direction" text NOT NULL,
  "file_name" text DEFAULT '' NOT NULL,
  "file_token" text DEFAULT '' NOT NULL,
  "source_label" text DEFAULT '' NOT NULL,
  "import_mode" text DEFAULT '' NOT NULL,
  "status" text NOT NULL,
  "summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "calculation_status" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "payload_deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "exchange_job_rows" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "job_id" uuid NOT NULL,
  "source_row" integer NOT NULL,
  "payload" jsonb NOT NULL,
  "action" text NOT NULL,
  "reason" text DEFAULT '' NOT NULL,
  "match_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "exchange_profiles" ADD CONSTRAINT "exchange_profiles_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_profiles" ADD CONSTRAINT "exchange_profiles_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_profile_fields" ADD CONSTRAINT "exchange_profile_fields_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_profile_fields" ADD CONSTRAINT "exchange_profile_fields_profile_id_exchange_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."exchange_profiles"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_profile_events" ADD CONSTRAINT "exchange_profile_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_profile_events" ADD CONSTRAINT "exchange_profile_events_profile_id_exchange_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."exchange_profiles"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_profile_events" ADD CONSTRAINT "exchange_profile_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_jobs" ADD CONSTRAINT "exchange_jobs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_jobs" ADD CONSTRAINT "exchange_jobs_profile_id_exchange_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."exchange_profiles"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_jobs" ADD CONSTRAINT "exchange_jobs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_job_rows" ADD CONSTRAINT "exchange_job_rows_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "exchange_job_rows" ADD CONSTRAINT "exchange_job_rows_job_id_exchange_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."exchange_jobs"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "exchange_profiles_org_name" ON "exchange_profiles" USING btree ("organization_id","name");
--> statement-breakpoint
COMMENT ON TABLE "exchange_jobs" IS 'Import and export history. Raw staged rows are deleted when a job reaches a terminal status. The summary and row-number reasons remain.';
--> statement-breakpoint
ALTER TABLE "exchange_profiles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "exchange_profiles" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "exchange_profiles" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "exchange_profile_fields" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "exchange_profile_fields" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "exchange_profile_fields" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "exchange_profile_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "exchange_profile_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "exchange_profile_events" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "exchange_jobs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "exchange_jobs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "exchange_jobs" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "exchange_job_rows" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "exchange_job_rows" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "exchange_job_rows" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "exchange_profiles", "exchange_profile_fields", "exchange_profile_events", "exchange_jobs", "exchange_job_rows" TO plu_app;
