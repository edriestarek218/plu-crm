CREATE TABLE "customers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "kind" text DEFAULT 'individual' NOT NULL,
  "display_name" text NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "email" text,
  "email_normalized" text,
  "phone" text,
  "phone_normalized" text,
  "preferred_language" text DEFAULT '' NOT NULL,
  "assigned_employee_id" uuid,
  "department_id" uuid,
  "acquisition_source" text DEFAULT '' NOT NULL,
  "tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "communication_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "archived_at" timestamp with time zone,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "contacts" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "customer_id" uuid NOT NULL,
  "name" text NOT NULL,
  "job_title" text DEFAULT '' NOT NULL,
  "email" text,
  "email_normalized" text,
  "phone" text,
  "phone_normalized" text,
  "is_primary" boolean DEFAULT false NOT NULL,
  "communication_preferences" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "archived_at" timestamp with time zone,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_external_refs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "customer_id" uuid NOT NULL,
  "source_label" text NOT NULL,
  "external_id" text NOT NULL,
  "entity_type" text DEFAULT 'customer' NOT NULL,
  "provenance" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "customer_activities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "customer_id" uuid NOT NULL,
  "contact_id" uuid,
  "kind" text NOT NULL,
  "event_type" text NOT NULL,
  "body" text DEFAULT '' NOT NULL,
  "actor_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_assigned_employee_id_employees_id_fk" FOREIGN KEY ("assigned_employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "contacts" ADD CONSTRAINT "contacts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "customer_external_refs" ADD CONSTRAINT "customer_external_refs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "customer_external_refs" ADD CONSTRAINT "customer_external_refs_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "customer_activities" ADD CONSTRAINT "customer_activities_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "customer_activities" ADD CONSTRAINT "customer_activities_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "customer_activities" ADD CONSTRAINT "customer_activities_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "customers_org_name" ON "customers" USING btree ("organization_id","display_name");
--> statement-breakpoint
CREATE INDEX "customers_org_email" ON "customers" USING btree ("organization_id","email_normalized");
--> statement-breakpoint
CREATE INDEX "customers_org_phone" ON "customers" USING btree ("organization_id","phone_normalized");
--> statement-breakpoint
CREATE INDEX "contacts_org_customer" ON "contacts" USING btree ("organization_id","customer_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "customer_external_refs_source" ON "customer_external_refs" USING btree ("organization_id","source_label","entity_type","external_id");
--> statement-breakpoint
CREATE INDEX "customer_activities_customer" ON "customer_activities" USING btree ("organization_id","customer_id","created_at");
--> statement-breakpoint
ALTER TABLE "customers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "customers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "customers" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "contacts" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "contacts" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "contacts" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "customer_external_refs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "customer_external_refs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "customer_external_refs" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "customer_activities" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "customer_activities" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "customer_activities" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "customers", "contacts", "customer_external_refs", "customer_activities" TO plu_app;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN "roles" r ON true
JOIN (VALUES
  ('owner', 'crm.customers', 'read'),
  ('owner', 'crm.customers', 'write'),
  ('owner', 'crm.customers', 'archive'),
  ('owner', 'crm.customers', 'export'),
  ('owner', 'crm.customers', 'tenant'),
  ('owner', 'crm.contacts', 'read'),
  ('owner', 'crm.contacts', 'write'),
  ('owner', 'crm.notes', 'read'),
  ('owner', 'crm.notes', 'write'),
  ('owner', 'crm.activity', 'read'),
  ('sales', 'crm.customers', 'read'),
  ('sales', 'crm.customers', 'write'),
  ('sales', 'crm.contacts', 'read'),
  ('sales', 'crm.contacts', 'write'),
  ('sales', 'crm.notes', 'read'),
  ('sales', 'crm.notes', 'write'),
  ('sales', 'crm.activity', 'read'),
  ('customer_support', 'crm.customers', 'read'),
  ('customer_support', 'crm.customers', 'tenant'),
  ('customer_support', 'crm.contacts', 'read'),
  ('customer_support', 'crm.notes', 'read'),
  ('customer_support', 'crm.notes', 'write'),
  ('customer_support', 'crm.activity', 'read')
) AS g(role_code, resource, action) ON g.role_code = r."code"
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT "id", 'customer', 'Customers', 'العملاء' FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT "id", 'contact', 'Contacts', 'جهات الاتصال' FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "fields" ("dataset_id", "key", "data_type", "source_kind", "label", "label_ar", "description", "sort_order", "required", "read_only", "protected", "options")
SELECT d."id", f.key, f.data_type, f.source_kind, f.label, f.label_ar, f.description, f.sort_order, f.required, f.read_only, f.protected, f.options::jsonb
FROM "datasets" d
JOIN (VALUES
  ('display_name', 'text', 'context', 'Display name', 'الاسم', 'The name shown in the directory.', 10, true, false, true, '[]'),
  ('kind', 'single_select', 'context', 'Kind', 'النوع', 'Individual or business.', 20, true, false, true, '["individual","business"]'),
  ('status', 'single_select', 'context', 'Status', 'الحالة', 'Active or inactive.', 30, false, false, false, '["active","inactive"]'),
  ('email', 'text', 'manual', 'Email', 'البريد', 'Original address. Matching uses a lowercase copy.', 40, false, false, false, '[]'),
  ('phone', 'text', 'manual', 'Phone', 'الهاتف', 'Original number, including the international code when it was provided.', 50, false, false, false, '[]'),
  ('preferred_language', 'text', 'manual', 'Preferred language', 'اللغة', '', 60, false, false, false, '[]'),
  ('acquisition_source', 'text', 'manual', 'Acquisition source', 'مصدر التعريف', '', 70, false, false, false, '[]'),
  ('tags', 'text', 'manual', 'Tags', 'الوسوم', 'Comma-separated labels.', 80, false, false, false, '[]')
) AS f(key, data_type, source_kind, label, label_ar, description, sort_order, required, read_only, protected, options) ON true
WHERE d."key" = 'customer'
  AND NOT EXISTS (SELECT 1 FROM "fields" existing WHERE existing."dataset_id" = d."id" AND existing."key" = f.key);
--> statement-breakpoint
INSERT INTO "fields" ("dataset_id", "key", "data_type", "source_kind", "label", "label_ar", "description", "sort_order", "required", "read_only", "protected", "options")
SELECT d."id", f.key, f.data_type, f.source_kind, f.label, f.label_ar, f.description, f.sort_order, f.required, f.read_only, f.protected, f.options::jsonb
FROM "datasets" d
JOIN (VALUES
  ('customer_id', 'reference', 'context', 'Customer', 'العميل', 'The customer this contact belongs to.', 10, true, true, true, '[]'),
  ('name', 'text', 'context', 'Name', 'الاسم', '', 20, true, false, true, '[]'),
  ('job_title', 'text', 'manual', 'Role', 'الدور', '', 30, false, false, false, '[]'),
  ('email', 'text', 'manual', 'Email', 'البريد', '', 40, false, false, false, '[]'),
  ('phone', 'text', 'manual', 'Phone', 'الهاتف', '', 50, false, false, false, '[]'),
  ('is_primary', 'boolean', 'manual', 'Primary contact', 'جهة أساسية', '', 60, false, false, false, '[]')
) AS f(key, data_type, source_kind, label, label_ar, description, sort_order, required, read_only, protected, options) ON true
WHERE d."key" = 'contact'
  AND NOT EXISTS (SELECT 1 FROM "fields" existing WHERE existing."dataset_id" = d."id" AND existing."key" = f.key);
