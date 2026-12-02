ALTER TABLE "organizations" ADD COLUMN "reporting_timezone" text DEFAULT 'UTC' NOT NULL;
--> statement-breakpoint
ALTER TABLE "customer_activities" ADD COLUMN "lead_id" uuid;
--> statement-breakpoint
ALTER TABLE "customer_activities" ADD COLUMN "task_id" uuid;
--> statement-breakpoint
ALTER TABLE "customer_activities" ADD COLUMN "follow_up_id" uuid;
--> statement-breakpoint
CREATE UNIQUE INDEX "customers_id_org" ON "customers" ("id", "organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "contacts_id_org" ON "contacts" ("id", "organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "employees_id_org" ON "employees" ("id", "organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "departments_id_org" ON "departments" ("id", "organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_invoices_id_org" ON "sales_invoices" ("id", "organization_id");
--> statement-breakpoint
CREATE TABLE "pipelines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "key" text NOT NULL,
  "name" text NOT NULL,
  "name_ar" text DEFAULT '' NOT NULL,
  "department_id" uuid,
  "archived_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pipeline_stages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "pipeline_id" uuid NOT NULL,
  "key" text NOT NULL,
  "name" text NOT NULL,
  "name_ar" text DEFAULT '' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "kind" text DEFAULT 'open' NOT NULL,
  "archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX "pipelines_org_key" ON "pipelines" ("organization_id", "key");
--> statement-breakpoint
CREATE UNIQUE INDEX "pipelines_id_org" ON "pipelines" ("id", "organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "pipeline_stages_pipeline_key" ON "pipeline_stages" ("pipeline_id", "key");
--> statement-breakpoint
CREATE UNIQUE INDEX "pipeline_stages_id_org" ON "pipeline_stages" ("id", "organization_id");
--> statement-breakpoint
CREATE TABLE "lead_counters" (
  "organization_id" uuid PRIMARY KEY NOT NULL,
  "next_value" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "business_number" text NOT NULL,
  "imported_lead_id" text,
  "customer_id" uuid NOT NULL,
  "contact_id" uuid,
  "department_id" uuid,
  "assigned_employee_id" uuid,
  "pipeline_id" uuid NOT NULL,
  "stage_id" uuid NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "source" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "priority" text DEFAULT 'normal' NOT NULL,
  "estimated_value" numeric(18, 4),
  "currency" text DEFAULT '' NOT NULL,
  "expected_close" date,
  "next_follow_up" date,
  "lost_reason" text DEFAULT '' NOT NULL,
  "tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "archived_at" timestamp with time zone,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "leads_relation" CHECK ("customer_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "leads_id_org" ON "leads" ("id", "organization_id");
--> statement-breakpoint
CREATE TABLE "lead_stage_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "lead_id" uuid NOT NULL,
  "from_stage_id" uuid,
  "to_stage_id" uuid NOT NULL,
  "reason" text DEFAULT '' NOT NULL,
  "actor_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tasks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "title" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "customer_id" uuid,
  "lead_id" uuid,
  "assigned_employee_id" uuid,
  "due_on" date,
  "priority" text DEFAULT 'normal' NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "completed_at" timestamp with time zone,
  "notes" text DEFAULT '' NOT NULL,
  "archived_at" timestamp with time zone,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "tasks_relationship" CHECK ("customer_id" IS NOT NULL OR "lead_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "follow_ups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "lead_id" uuid,
  "customer_id" uuid,
  "employee_id" uuid,
  "scheduled_on" date NOT NULL,
  "method" text DEFAULT '' NOT NULL,
  "outcome" text DEFAULT '' NOT NULL,
  "body" text DEFAULT '' NOT NULL,
  "next_on" date,
  "completed_at" timestamp with time zone,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "follow_ups_relationship" CHECK ("customer_id" IS NOT NULL OR "lead_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "document_references" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "customer_id" uuid,
  "lead_id" uuid,
  "invoice_id" uuid,
  "source_label" text NOT NULL,
  "document_type" text NOT NULL,
  "external_id" text NOT NULL,
  "department_id" uuid,
  "reference_date" date,
  "imported_value" numeric(18, 4),
  "provenance" text DEFAULT '' NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "document_references_relationship" CHECK ("customer_id" IS NOT NULL OR "lead_id" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "saved_views" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "user_id" uuid NOT NULL,
  "dataset_key" text NOT NULL,
  "name" text NOT NULL,
  "filters" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "column_keys" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "view_mode" text DEFAULT 'list' NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pipelines" ADD CONSTRAINT "pipelines_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "pipelines" ADD CONSTRAINT "pipelines_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "pipeline_stages" ADD CONSTRAINT "pipeline_stages_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "pipeline_stages" ADD CONSTRAINT "pipeline_stages_pipeline_id_pipelines_id_fk" FOREIGN KEY ("pipeline_id") REFERENCES "public"."pipelines"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lead_counters" ADD CONSTRAINT "lead_counters_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "public"."customers"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_pipeline_org_fk" FOREIGN KEY ("pipeline_id", "organization_id") REFERENCES "public"."pipelines"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_stage_org_fk" FOREIGN KEY ("stage_id", "organization_id") REFERENCES "public"."pipeline_stages"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_employee_org_fk" FOREIGN KEY ("assigned_employee_id", "organization_id") REFERENCES "public"."employees"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_department_org_fk" FOREIGN KEY ("department_id", "organization_id") REFERENCES "public"."departments"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "leads" ADD CONSTRAINT "leads_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lead_stage_events" ADD CONSTRAINT "lead_stage_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lead_stage_events" ADD CONSTRAINT "lead_stage_events_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "lead_stage_events" ADD CONSTRAINT "lead_stage_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "public"."customers"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_lead_org_fk" FOREIGN KEY ("lead_id", "organization_id") REFERENCES "public"."leads"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_employee_org_fk" FOREIGN KEY ("assigned_employee_id", "organization_id") REFERENCES "public"."employees"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "public"."customers"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_lead_org_fk" FOREIGN KEY ("lead_id", "organization_id") REFERENCES "public"."leads"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_employee_org_fk" FOREIGN KEY ("employee_id", "organization_id") REFERENCES "public"."employees"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "follow_ups" ADD CONSTRAINT "follow_ups_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "document_references" ADD CONSTRAINT "document_references_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "document_references" ADD CONSTRAINT "document_references_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "public"."customers"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "document_references" ADD CONSTRAINT "document_references_lead_org_fk" FOREIGN KEY ("lead_id", "organization_id") REFERENCES "public"."leads"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "document_references" ADD CONSTRAINT "document_references_invoice_org_fk" FOREIGN KEY ("invoice_id", "organization_id") REFERENCES "public"."sales_invoices"("id", "organization_id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "document_references" ADD CONSTRAINT "document_references_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "saved_views" ADD CONSTRAINT "saved_views_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "pipeline_stages_org" ON "pipeline_stages" ("organization_id", "pipeline_id", "sort_order");
--> statement-breakpoint
CREATE UNIQUE INDEX "leads_org_business" ON "leads" ("organization_id", "business_number");
--> statement-breakpoint
CREATE INDEX "leads_org_stage" ON "leads" ("organization_id", "stage_id");
--> statement-breakpoint
CREATE INDEX "leads_org_assigned" ON "leads" ("organization_id", "assigned_employee_id");
--> statement-breakpoint
CREATE INDEX "leads_org_department" ON "leads" ("organization_id", "department_id");
--> statement-breakpoint
CREATE INDEX "leads_org_customer" ON "leads" ("organization_id", "customer_id");
--> statement-breakpoint
CREATE INDEX "leads_org_status" ON "leads" ("organization_id", "status");
--> statement-breakpoint
CREATE INDEX "leads_imported" ON "leads" ("organization_id", "imported_lead_id");
--> statement-breakpoint
CREATE INDEX "lead_stage_events_lead" ON "lead_stage_events" ("organization_id", "lead_id", "created_at");
--> statement-breakpoint
CREATE INDEX "tasks_org_assigned" ON "tasks" ("organization_id", "assigned_employee_id", "due_on");
--> statement-breakpoint
CREATE INDEX "tasks_org_customer" ON "tasks" ("organization_id", "customer_id");
--> statement-breakpoint
CREATE INDEX "tasks_org_lead" ON "tasks" ("organization_id", "lead_id");
--> statement-breakpoint
CREATE INDEX "tasks_org_status" ON "tasks" ("organization_id", "status", "due_on");
--> statement-breakpoint
CREATE INDEX "follow_ups_org_lead" ON "follow_ups" ("organization_id", "lead_id", "created_at");
--> statement-breakpoint
CREATE INDEX "follow_ups_org_customer" ON "follow_ups" ("organization_id", "customer_id");
--> statement-breakpoint
CREATE INDEX "follow_ups_org_schedule" ON "follow_ups" ("organization_id", "scheduled_on");
--> statement-breakpoint
CREATE UNIQUE INDEX "document_references_source" ON "document_references" ("organization_id", "source_label", "document_type", "external_id");
--> statement-breakpoint
CREATE INDEX "document_references_customer" ON "document_references" ("organization_id", "customer_id");
--> statement-breakpoint
CREATE INDEX "document_references_lead" ON "document_references" ("organization_id", "lead_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "saved_views_user" ON "saved_views" ("organization_id", "user_id", "dataset_key", "name");
--> statement-breakpoint
ALTER TABLE "pipelines" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "pipelines" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "pipelines" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "pipeline_stages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "pipeline_stages" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "pipeline_stages" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "lead_counters" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "lead_counters" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "lead_counters" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "leads" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "leads" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "leads" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "lead_stage_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "lead_stage_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "lead_stage_events" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "tasks" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tasks" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "tasks" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "follow_ups" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "follow_ups" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "follow_ups" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "document_references" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "document_references" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "document_references" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "saved_views" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "saved_views" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "saved_views" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "pipelines", "pipeline_stages", "lead_counters", "leads", "lead_stage_events", "tasks", "follow_ups", "document_references", "saved_views" TO plu_app;
--> statement-breakpoint
INSERT INTO "pipelines" ("organization_id", "key", "name", "name_ar")
SELECT "id", 'default', 'Default pipeline', 'مسار افتراضي' FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "pipelines" ("organization_id", "key", "name", "department_id")
SELECT d."organization_id", d."key", d."name" || ' pipeline', d."id"
FROM "departments" d
WHERE d."key" IN ('flowers', 'events')
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "pipeline_stages" ("organization_id", "pipeline_id", "key", "name", "name_ar", "sort_order", "kind")
SELECT p."organization_id", p."id", s.key, s.name, s.name_ar, s.sort_order, s.kind
FROM "pipelines" p
JOIN (VALUES
  ('new', 'New', 'جديد', 10, 'open'),
  ('working', 'In progress', 'قيد المتابعة', 20, 'open'),
  ('proposal', 'Proposal', 'عرض', 30, 'open'),
  ('won', 'Won', 'مكتسب', 40, 'won'),
  ('lost', 'Lost', 'خسارة', 50, 'lost')
) AS s(key, name, name_ar, sort_order, kind) ON true
WHERE NOT EXISTS (SELECT 1 FROM "pipeline_stages" existing WHERE existing."pipeline_id" = p."id" AND existing."key" = s.key);
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN "roles" r ON true
JOIN (VALUES
  ('owner', 'crm.leads', 'read'),
  ('owner', 'crm.leads', 'write'),
  ('owner', 'crm.leads', 'archive'),
  ('owner', 'crm.leads', 'export'),
  ('owner', 'crm.leads', 'tenant'),
  ('owner', 'crm.leads', 'assign'),
  ('owner', 'crm.pipeline', 'read'),
  ('owner', 'crm.pipeline', 'write'),
  ('owner', 'crm.tasks', 'read'),
  ('owner', 'crm.tasks', 'write'),
  ('owner', 'crm.tasks', 'assign'),
  ('owner', 'crm.followups', 'read'),
  ('owner', 'crm.followups', 'write'),
  ('sales', 'crm.leads', 'read'),
  ('sales', 'crm.leads', 'write'),
  ('sales', 'crm.pipeline', 'read'),
  ('sales', 'crm.tasks', 'read'),
  ('sales', 'crm.tasks', 'write'),
  ('sales', 'crm.followups', 'read'),
  ('sales', 'crm.followups', 'write'),
  ('marketing', 'crm.leads', 'read'),
  ('marketing', 'crm.leads', 'tenant'),
  ('manager', 'crm.customers', 'read'),
  ('manager', 'crm.customers', 'department'),
  ('manager', 'crm.leads', 'read'),
  ('manager', 'crm.leads', 'department'),
  ('manager', 'crm.pipeline', 'read'),
  ('manager', 'crm.tasks', 'read'),
  ('manager', 'crm.followups', 'read'),
  ('manager', 'crm.activity', 'read'),
  ('customer_support', 'crm.leads', 'read'),
  ('customer_support', 'crm.leads', 'tenant'),
  ('customer_support', 'crm.pipeline', 'read'),
  ('customer_support', 'crm.tasks', 'read'),
  ('customer_support', 'crm.tasks', 'write'),
  ('customer_support', 'crm.followups', 'read'),
  ('customer_support', 'crm.followups', 'write'),
  ('employee', 'crm.customers', 'read'),
  ('employee', 'crm.leads', 'read'),
  ('employee', 'crm.tasks', 'read'),
  ('employee', 'crm.tasks', 'write'),
  ('employee', 'crm.followups', 'read'),
  ('employee', 'crm.followups', 'write')
) AS g(role_code, resource, action) ON g.role_code = r."code"
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT "id", 'lead', 'Leads', 'الفرص' FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT "id", 'task', 'Tasks', 'المهام' FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT "id", 'follow_up', 'Follow-ups', 'المتابعات' FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "fields" ("dataset_id", "key", "data_type", "source_kind", "label", "label_ar", "description", "sort_order", "required", "read_only", "protected", "options")
SELECT d."id", f.key, f.data_type, f.source_kind, f.label, f.label_ar, f.description, f.sort_order, f.required, f.read_only, f.protected, f.options::jsonb
FROM "datasets" d
JOIN (VALUES
  ('business_number', 'text', 'context', 'Lead ID', 'رقم الفرصة', 'Stable business identifier. It is not an invoice number.', 10, true, true, true, '[]'),
  ('title', 'text', 'manual', 'Title', 'العنوان', '', 20, true, false, true, '[]'),
  ('customer_id', 'reference', 'context', 'Customer', 'العميل', '', 30, true, true, true, '[]'),
  ('imported_lead_id', 'text', 'imported', 'Imported lead ID', 'رقم مستورد', 'Original identifier from a source file.', 40, false, false, false, '[]'),
  ('source', 'text', 'manual', 'Source', 'المصدر', 'Seller source note. Marketing does not overwrite it.', 50, false, false, false, '[]'),
  ('status', 'single_select', 'context', 'Status', 'الحالة', '', 60, false, true, true, '["open","won","lost"]'),
  ('priority', 'single_select', 'manual', 'Priority', 'الأولوية', '', 70, false, false, false, '["low","normal","high"]'),
  ('estimated_value', 'decimal', 'manual', 'Estimated value', 'قيمة تقديرية', 'Not verified revenue.', 80, false, false, false, '[]')
) AS f(key, data_type, source_kind, label, label_ar, description, sort_order, required, read_only, protected, options) ON true
WHERE d."key" = 'lead'
  AND NOT EXISTS (SELECT 1 FROM "fields" existing WHERE existing."dataset_id" = d."id" AND existing."key" = f.key);
--> statement-breakpoint
INSERT INTO "fields" ("dataset_id", "key", "data_type", "source_kind", "label", "label_ar", "description", "sort_order", "required", "read_only", "protected", "options")
SELECT d."id", f.key, f.data_type, f.source_kind, f.label, f.label_ar, '', f.sort_order, f.required, false, f.protected, '[]'::jsonb
FROM "datasets" d
JOIN (VALUES
  ('title', 'text', 'manual', 'Title', 'العنوان', 10, true, true),
  ('due_on', 'date', 'manual', 'Due date', 'تاريخ الاستحقاق', 20, false, false),
  ('status', 'single_select', 'context', 'Status', 'الحالة', 30, false, true),
  ('priority', 'single_select', 'manual', 'Priority', 'الأولوية', 40, false, false)
) AS f(key, data_type, source_kind, label, label_ar, sort_order, required, protected) ON true
WHERE d."key" = 'task'
  AND NOT EXISTS (SELECT 1 FROM "fields" existing WHERE existing."dataset_id" = d."id" AND existing."key" = f.key);
--> statement-breakpoint
INSERT INTO "fields" ("dataset_id", "key", "data_type", "source_kind", "label", "label_ar", "description", "sort_order", "required", "read_only", "protected", "options")
SELECT d."id", f.key, f.data_type, f.source_kind, f.label, f.label_ar, '', f.sort_order, f.required, false, true, '[]'::jsonb
FROM "datasets" d
JOIN (VALUES
  ('lead_id', 'reference', 'context', 'Lead', 'الفرصة', 10, false),
  ('scheduled_on', 'date', 'manual', 'Scheduled date', 'تاريخ المتابعة', 20, true),
  ('method', 'text', 'manual', 'Method', 'وسيلة التواصل', 30, false),
  ('outcome', 'text', 'manual', 'Outcome', 'النتيجة', 40, false),
  ('body', 'text', 'manual', 'Notes', 'ملاحظات', 50, false)
) AS f(key, data_type, source_kind, label, label_ar, sort_order, required) ON true
WHERE d."key" = 'follow_up'
  AND NOT EXISTS (SELECT 1 FROM "fields" existing WHERE existing."dataset_id" = d."id" AND existing."key" = f.key);
