ALTER TABLE "formulas" ADD COLUMN "name_ar" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "formula_versions" ADD COLUMN "approved_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "formula_versions" ADD COLUMN "approved_by" uuid;
--> statement-breakpoint
ALTER TABLE "formula_versions" ADD COLUMN "approval_note" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "formula_versions" ADD CONSTRAINT "formula_versions_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
COMMENT ON COLUMN "formula_versions"."approved_at" IS 'Set when an owner approves a draft. Publication requires it. Existing published invoice versions predate this step and stay authoritative.';
--> statement-breakpoint
COMMENT ON COLUMN "field_values"."value_decimal" IS 'Percentage columns store percentage points at numeric(18,4). 12.5% is 12.5000, not the fraction 0.125. No stored percentage was rewritten.';
--> statement-breakpoint
CREATE TABLE "calculation_period_locks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "dataset_key" text NOT NULL,
  "period_start" date NOT NULL,
  "period_end" date NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "locked_by" uuid,
  "locked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calculation_results" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "dataset_key" text NOT NULL,
  "record_id" uuid NOT NULL,
  "formula_id" uuid NOT NULL,
  "formula_version_id" uuid NOT NULL,
  "field_key" text NOT NULL,
  "result_numeric" numeric(18, 4),
  "result_text" text,
  "status" text NOT NULL,
  "error_message" text,
  "input_snapshot" jsonb,
  "calculated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calculation_result_history" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "dataset_key" text NOT NULL,
  "record_id" uuid NOT NULL,
  "formula_id" uuid NOT NULL,
  "formula_version_id" uuid NOT NULL,
  "field_key" text NOT NULL,
  "result_numeric" numeric(18, 4),
  "result_text" text,
  "status" text NOT NULL,
  "error_message" text,
  "input_snapshot" jsonb,
  "calculated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "formula_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "formula_id" uuid,
  "actor_id" uuid,
  "action" text NOT NULL,
  "detail" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calculation_period_locks" ADD CONSTRAINT "calculation_period_locks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calculation_period_locks" ADD CONSTRAINT "calculation_period_locks_locked_by_users_id_fk" FOREIGN KEY ("locked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calculation_results" ADD CONSTRAINT "calculation_results_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calculation_results" ADD CONSTRAINT "calculation_results_formula_id_formulas_id_fk" FOREIGN KEY ("formula_id") REFERENCES "public"."formulas"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calculation_results" ADD CONSTRAINT "calculation_results_formula_version_id_formula_versions_id_fk" FOREIGN KEY ("formula_version_id") REFERENCES "public"."formula_versions"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calculation_result_history" ADD CONSTRAINT "calculation_result_history_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calculation_result_history" ADD CONSTRAINT "calculation_result_history_formula_id_formulas_id_fk" FOREIGN KEY ("formula_id") REFERENCES "public"."formulas"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "calculation_result_history" ADD CONSTRAINT "calculation_result_history_formula_version_id_formula_versions_id_fk" FOREIGN KEY ("formula_version_id") REFERENCES "public"."formula_versions"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "formula_events" ADD CONSTRAINT "formula_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "formula_events" ADD CONSTRAINT "formula_events_formula_id_formulas_id_fk" FOREIGN KEY ("formula_id") REFERENCES "public"."formulas"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "formula_events" ADD CONSTRAINT "formula_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "calculation_results_record_field" ON "calculation_results" USING btree ("organization_id","dataset_key","record_id","field_key");
--> statement-breakpoint
ALTER TABLE "calculation_period_locks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "calculation_period_locks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "calculation_period_locks" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "calculation_results" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "calculation_results" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "calculation_results" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "calculation_result_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "calculation_result_history" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "calculation_result_history" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "formula_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "formula_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "formula_events" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "calculation_period_locks", "calculation_results", "calculation_result_history", "formula_events" TO plu_app;
