-- Phase 6: JD operations and commission data. See docs/plans/phase-6-jd-operations.md.
CREATE UNIQUE INDEX IF NOT EXISTS "operational_handovers_id_org" ON "operational_handovers" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "operational_handovers"
  ADD COLUMN IF NOT EXISTS "form_state" text CHECK ("form_state" IN ('draft', 'submitted', 'returned', 'accepted')),
  ADD COLUMN IF NOT EXISTS "customer_id" uuid,
  ADD COLUMN IF NOT EXISTS "order_number" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "service" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "specification" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "quantity" numeric(18, 4) CHECK ("quantity" IS NULL OR "quantity" > 0),
  ADD COLUMN IF NOT EXISTS "scheduled_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "location" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "approved_price" numeric(18, 4) CHECK ("approved_price" IS NULL OR "approved_price" >= 0),
  ADD COLUMN IF NOT EXISTS "approved_discount" numeric(18, 4) CHECK ("approved_discount" IS NULL OR "approved_discount" >= 0),
  ADD COLUMN IF NOT EXISTS "payment_status" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "special_requirements" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "return_gaps" text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "return_count" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "submitted_by" uuid,
  ADD COLUMN IF NOT EXISTS "submitted_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "reviewed_by" uuid,
  ADD COLUMN IF NOT EXISTS "reviewed_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "operational_handovers" DROP CONSTRAINT IF EXISTS "operational_handovers_customer_org_fk";
--> statement-breakpoint
ALTER TABLE "operational_handovers" ADD CONSTRAINT "operational_handovers_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers"("id", "organization_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "operational_handovers_form_state" ON "operational_handovers" ("organization_id", "form_state");
--> statement-breakpoint
ALTER TABLE "sales_targets" ADD COLUMN IF NOT EXISTS "target_commission" numeric(18, 4) CHECK ("target_commission" IS NULL OR "target_commission" >= 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "technical_approval_alternates" (
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "department_id" uuid NOT NULL,
  "employee_id" uuid NOT NULL,
  "appointed_by" uuid NOT NULL REFERENCES "users"("id"),
  "appointed_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("organization_id", "department_id"),
  CONSTRAINT "technical_approval_alternates_department_org_fk" FOREIGN KEY ("department_id", "organization_id") REFERENCES "departments"("id", "organization_id"),
  CONSTRAINT "technical_approval_alternates_employee_org_fk" FOREIGN KEY ("employee_id", "organization_id") REFERENCES "employees"("id", "organization_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "technical_approvals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "handover_id" uuid NOT NULL,
  "department_id" uuid NOT NULL,
  "requested_by" uuid NOT NULL REFERENCES "users"("id"),
  "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'approved', 'rejected')),
  "note" text NOT NULL DEFAULT '',
  "decided_by" uuid REFERENCES "users"("id"),
  "decided_as" text CHECK ("decided_as" IN ('grant', 'alternate')),
  "decided_at" timestamptz,
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "technical_approvals_handover_org_fk" FOREIGN KEY ("handover_id", "organization_id") REFERENCES "operational_handovers"("id", "organization_id"),
  CONSTRAINT "technical_approvals_department_org_fk" FOREIGN KEY ("department_id", "organization_id") REFERENCES "departments"("id", "organization_id"),
  CONSTRAINT "technical_approvals_no_self" CHECK ("decided_by" IS NULL OR "decided_by" <> "requested_by"),
  CONSTRAINT "technical_approvals_reject_note" CHECK ("status" <> 'rejected' OR "note" <> '')
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "technical_approvals_one_open" ON "technical_approvals" ("organization_id", "handover_id", "department_id") WHERE "status" = 'pending';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "quality_checklist_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "kind" text NOT NULL CHECK ("kind" IN ('flowers', 'events')),
  "name" text NOT NULL,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "quality_checklist_templates_kind" ON "quality_checklist_templates" ("organization_id", "kind");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "quality_checklist_templates_id_org" ON "quality_checklist_templates" ("id", "organization_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "quality_checklist_template_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "template_id" uuid NOT NULL,
  "label" text NOT NULL CHECK ("label" <> ''),
  "required" boolean NOT NULL DEFAULT true,
  "active" boolean NOT NULL DEFAULT true,
  "sort_order" integer NOT NULL DEFAULT 0,
  CONSTRAINT "quality_checklist_template_items_template_org_fk" FOREIGN KEY ("template_id", "organization_id") REFERENCES "quality_checklist_templates"("id", "organization_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "quality_checklist_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "template_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "handover_id" uuid NOT NULL,
  "status" text NOT NULL DEFAULT 'open' CHECK ("status" IN ('open', 'completed')),
  "result" text CHECK ("result" IN ('passed', 'failed')),
  "started_by" uuid NOT NULL REFERENCES "users"("id"),
  "completed_by" uuid REFERENCES "users"("id"),
  "completed_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "quality_checklist_runs_template_org_fk" FOREIGN KEY ("template_id", "organization_id") REFERENCES "quality_checklist_templates"("id", "organization_id"),
  CONSTRAINT "quality_checklist_runs_handover_org_fk" FOREIGN KEY ("handover_id", "organization_id") REFERENCES "operational_handovers"("id", "organization_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "quality_checklist_runs_id_org" ON "quality_checklist_runs" ("id", "organization_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "quality_checklist_run_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "run_id" uuid NOT NULL,
  "label" text NOT NULL,
  "required" boolean NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "answer" text CHECK ("answer" IN ('pass', 'fail', 'na')),
  "note" text NOT NULL DEFAULT '',
  "answered_by" uuid REFERENCES "users"("id"),
  "answered_at" timestamptz,
  CONSTRAINT "quality_checklist_run_items_run_org_fk" FOREIGN KEY ("run_id", "organization_id") REFERENCES "quality_checklist_runs"("id", "organization_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "quality_checklist_run_items_run" ON "quality_checklist_run_items" ("organization_id", "run_id", "sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "material_log_entries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "entry_type" text NOT NULL CHECK ("entry_type" IN ('consumption', 'waste', 'damage', 'extra_cost')),
  "item" text NOT NULL CHECK ("item" <> ''),
  "quantity" numeric(18, 4) CHECK ("quantity" IS NULL OR "quantity" > 0),
  "unit" text NOT NULL DEFAULT '',
  "cost" numeric(18, 4) CHECK ("cost" IS NULL OR "cost" >= 0),
  "department_id" uuid NOT NULL,
  "occurred_on" date NOT NULL,
  "reason" text NOT NULL DEFAULT '',
  "handover_id" uuid,
  "status" text NOT NULL DEFAULT 'pending' CHECK ("status" IN ('pending', 'verified', 'rejected')),
  "verified_by" uuid REFERENCES "users"("id"),
  "verified_at" timestamptz,
  "verify_note" text NOT NULL DEFAULT '',
  "created_by" uuid NOT NULL REFERENCES "users"("id"),
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "material_log_entries_department_org_fk" FOREIGN KEY ("department_id", "organization_id") REFERENCES "departments"("id", "organization_id"),
  CONSTRAINT "material_log_entries_handover_org_fk" FOREIGN KEY ("handover_id", "organization_id") REFERENCES "operational_handovers"("id", "organization_id"),
  CONSTRAINT "material_log_entries_no_self_verify" CHECK ("verified_by" IS NULL OR "verified_by" <> "created_by"),
  CONSTRAINT "material_log_entries_quantity" CHECK ("entry_type" = 'extra_cost' OR "quantity" IS NOT NULL),
  CONSTRAINT "material_log_entries_reject_note" CHECK ("status" <> 'rejected' OR "verify_note" <> '')
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "material_log_entries_period" ON "material_log_entries" ("organization_id", "department_id", "occurred_on");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "training_competencies" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "employee_id" uuid NOT NULL,
  "competency" text NOT NULL CHECK ("competency" <> ''),
  "level" text NOT NULL DEFAULT 'beginner' CHECK ("level" IN ('beginner', 'developing', 'competent', 'expert')),
  "target_on" date,
  "status" text NOT NULL DEFAULT 'planned' CHECK ("status" IN ('planned', 'in_progress', 'ready_for_review', 'signed_off')),
  "notes" text NOT NULL DEFAULT '',
  "signed_off_by" uuid REFERENCES "users"("id"),
  "signed_off_at" timestamptz,
  "created_by" uuid NOT NULL REFERENCES "users"("id"),
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "training_competencies_employee_org_fk" FOREIGN KEY ("employee_id", "organization_id") REFERENCES "employees"("id", "organization_id"),
  CONSTRAINT "training_competencies_sign_off" CHECK (("status" = 'signed_off') = ("signed_off_at" IS NOT NULL AND "signed_off_by" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "training_competencies_employee" ON "training_competencies" ("organization_id", "employee_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "daily_updates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "employee_id" uuid NOT NULL,
  "work_date" date NOT NULL,
  "done" text NOT NULL DEFAULT '',
  "blockers" text NOT NULL DEFAULT '',
  "plan" text NOT NULL DEFAULT '',
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "daily_updates_employee_org_fk" FOREIGN KEY ("employee_id", "organization_id") REFERENCES "employees"("id", "organization_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "daily_updates_one_per_day" ON "daily_updates" ("organization_id", "employee_id", "work_date");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "commission_queries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "employee_id" uuid NOT NULL,
  "requester_user_id" uuid NOT NULL REFERENCES "users"("id"),
  "period" text NOT NULL CHECK ("period" ~ '^\d{4}-\d{2}$'),
  "line" text NOT NULL DEFAULT '',
  "reason" text NOT NULL CHECK ("reason" <> ''),
  "status" text NOT NULL DEFAULT 'open' CHECK ("status" IN ('open', 'answered', 'resolved', 'rejected', 'withdrawn')),
  "answer" text NOT NULL DEFAULT '',
  "answered_by" uuid REFERENCES "users"("id"),
  "answered_at" timestamptz,
  "closed_note" text NOT NULL DEFAULT '',
  "closed_by" uuid REFERENCES "users"("id"),
  "closed_at" timestamptz,
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "commission_queries_employee_org_fk" FOREIGN KEY ("employee_id", "organization_id") REFERENCES "employees"("id", "organization_id"),
  CONSTRAINT "commission_queries_no_self_answer" CHECK ("answered_by" IS NULL OR "answered_by" <> "requester_user_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "commission_queries_lookup" ON "commission_queries" ("organization_id", "status", "created_at");
--> statement-breakpoint
ALTER TABLE "technical_approval_alternates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "technical_approval_alternates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "technical_approval_alternates";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "technical_approval_alternates" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "technical_approvals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "technical_approvals" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "technical_approvals";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "technical_approvals" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "quality_checklist_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "quality_checklist_templates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "quality_checklist_templates";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "quality_checklist_templates" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "quality_checklist_template_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "quality_checklist_template_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "quality_checklist_template_items";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "quality_checklist_template_items" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "quality_checklist_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "quality_checklist_runs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "quality_checklist_runs";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "quality_checklist_runs" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "quality_checklist_run_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "quality_checklist_run_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "quality_checklist_run_items";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "quality_checklist_run_items" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "material_log_entries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "material_log_entries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "material_log_entries";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "material_log_entries" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "training_competencies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "training_competencies" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "training_competencies";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "training_competencies" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "daily_updates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "daily_updates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "daily_updates";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "daily_updates" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "commission_queries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "commission_queries" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "commission_queries";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "commission_queries" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "technical_approval_alternates", "technical_approvals", "quality_checklist_templates", "quality_checklist_template_items", "quality_checklist_runs", "quality_checklist_run_items", "material_log_entries", "training_competencies", "daily_updates", "commission_queries" TO plu_app;
--> statement-breakpoint
-- Keep every event allowed by earlier migrations and add the two commission query events.
ALTER TABLE "notification_rules" DROP CONSTRAINT IF EXISTS "notification_rules_event_check";
--> statement-breakpoint
ALTER TABLE "notification_rules" ADD CONSTRAINT "notification_rules_event_check" CHECK ("event" IN ('lead.assigned', 'task.assigned', 'lead.stage_changed', 'request.submitted', 'request.decided', 'commission.query_raised', 'commission.query_answered'));
--> statement-breakpoint
CREATE OR REPLACE FUNCTION seed_jd_defaults_for(org uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE template uuid;
BEGIN
  INSERT INTO "notification_rules" ("organization_id", "event", "recipient")
  VALUES (org, 'commission.query_raised', 'department_managers'), (org, 'commission.query_answered', 'requester')
  ON CONFLICT ("organization_id", "event", "recipient") DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM "quality_checklist_templates" WHERE "organization_id" = org AND "kind" = 'flowers') THEN
    INSERT INTO "quality_checklist_templates" ("organization_id", "kind", "name") VALUES (org, 'flowers', 'Flowers quality checklist') RETURNING "id" INTO template;
    INSERT INTO "quality_checklist_template_items" ("organization_id", "template_id", "label", "required", "sort_order") VALUES
      (org, template, 'Design and composition match the approved specification', true, 1),
      (org, template, 'Flower freshness and condition checked', true, 2),
      (org, template, 'Materials and quantities match the order', true, 3),
      (org, template, 'Finishing, wrapping and packaging checked', true, 4),
      (org, template, 'Card, message or labelling checked', false, 5),
      (org, template, 'Ready on time for dispatch or handover', true, 6);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "quality_checklist_templates" WHERE "organization_id" = org AND "kind" = 'events') THEN
    INSERT INTO "quality_checklist_templates" ("organization_id", "kind", "name") VALUES (org, 'events', 'Events quality checklist') RETURNING "id" INTO template;
    INSERT INTO "quality_checklist_template_items" ("organization_id", "template_id", "label", "required", "sort_order") VALUES
      (org, template, 'Setup matches the approved event brief and design', true, 1),
      (org, template, 'Venue, date and time confirmed', true, 2),
      (org, template, 'Materials, equipment, suppliers and transport confirmed', true, 3),
      (org, template, 'Floral and decor elements checked', true, 4),
      (org, template, 'Safety checks completed', true, 5),
      (org, template, 'Exceptions documented', false, 6),
      (org, template, 'Ready before the event start', true, 7);
  END IF;
END $$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION seed_jd_defaults() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM seed_jd_defaults_for(NEW."id");
  RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS organizations_seed_jd_defaults ON "organizations";
--> statement-breakpoint
CREATE TRIGGER organizations_seed_jd_defaults AFTER INSERT ON "organizations" FOR EACH ROW EXECUTE FUNCTION seed_jd_defaults();
--> statement-breakpoint
SELECT seed_jd_defaults_for("id") FROM "organizations";
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'operations.workspace', 'write'), ('owner', 'operations.workspace', 'admin'),
  ('owner', 'daily_updates', 'write'), ('owner', 'daily_updates', 'review'), ('owner', 'daily_updates', 'tenant'),
  ('owner', 'commission.disputes', 'review'), ('owner', 'commission.disputes', 'tenant'),
  ('finance', 'daily_updates', 'write'), ('finance', 'commission.disputes', 'review'), ('finance', 'commission.disputes', 'tenant'),
  ('sales', 'daily_updates', 'write'), ('sales', 'commission.disputes', 'write'),
  ('marketing', 'daily_updates', 'write'),
  ('manager', 'daily_updates', 'write'), ('manager', 'daily_updates', 'review'),
  ('customer_support', 'daily_updates', 'write'),
  ('employee', 'daily_updates', 'write'),
  ('sales_manager', 'daily_updates', 'write'), ('sales_manager', 'daily_updates', 'review'), ('sales_manager', 'commission.disputes', 'write'), ('sales_manager', 'commission.disputes', 'review'),
  ('operations_manager', 'daily_updates', 'write'), ('operations_manager', 'daily_updates', 'review'),
  ('operations_manager', 'operations.workspace', 'write'), ('operations_manager', 'operations.workspace', 'admin'), ('operations_manager', 'operations.technical_approval', 'approve'),
  ('operations_member', 'daily_updates', 'write'), ('operations_member', 'operations.workspace', 'write')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
