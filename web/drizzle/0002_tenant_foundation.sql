CREATE OR REPLACE FUNCTION app_current_org() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT NULLIF(current_setting('app.current_org', true), '')::uuid
$$;
--> statement-breakpoint
CREATE TABLE "organizations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "key" text NOT NULL,
  "name" text NOT NULL,
  "synthetic" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "organizations_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "organization_memberships" (
  "organization_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  CONSTRAINT "organization_memberships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id"),
  CONSTRAINT "organization_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id"),
  CONSTRAINT "organization_memberships_pk" PRIMARY KEY("organization_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "departments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "key" text NOT NULL,
  "name" text NOT NULL,
  CONSTRAINT "departments_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "departments_org_key" ON "departments" USING btree ("organization_id","key");
--> statement-breakpoint
CREATE TABLE "employees" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "user_id" uuid,
  "department_id" uuid,
  "display_name" text NOT NULL,
  "confidential" boolean DEFAULT false NOT NULL,
  CONSTRAINT "employees_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id"),
  CONSTRAINT "employees_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id"),
  CONSTRAINT "employees_department_id_departments_id_fk" FOREIGN KEY ("department_id") REFERENCES "public"."departments"("id")
);
--> statement-breakpoint
CREATE TABLE "permission_grants" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid,
  "role_id" uuid NOT NULL,
  "resource" text NOT NULL,
  "action" text NOT NULL,
  CONSTRAINT "permission_grants_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id"),
  CONSTRAINT "permission_grants_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "permission_grants_tenant" ON "permission_grants" USING btree ("organization_id","role_id","resource","action") WHERE "organization_id" IS NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX "permission_grants_platform" ON "permission_grants" USING btree ("role_id","resource","action") WHERE "organization_id" IS NULL;
--> statement-breakpoint
CREATE TABLE "brand_settings" (
  "organization_id" uuid PRIMARY KEY NOT NULL,
  "product_name" text DEFAULT 'PLU' NOT NULL,
  "attribution" text DEFAULT 'Powered by Scortech' NOT NULL,
  "logo_url" text,
  "name_legally_cleared" boolean DEFAULT false NOT NULL,
  CONSTRAINT "brand_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id")
);
--> statement-breakpoint
CREATE TABLE "external_source_references" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "dataset_key" text NOT NULL,
  "record_id" uuid NOT NULL,
  "source_label" text NOT NULL,
  "canonical_field_key" text NOT NULL,
  "external_value" text,
  CONSTRAINT "external_source_references_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id")
);
--> statement-breakpoint
CREATE INDEX "external_source_references_record" ON "external_source_references" USING btree ("organization_id","dataset_key","record_id");
--> statement-breakpoint
CREATE TABLE "import_field_mappings" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "dataset_id" uuid NOT NULL,
  "canonical_field_key" text NOT NULL,
  "source_header" text NOT NULL,
  "source_column" text NOT NULL,
  "source_workbook" text NOT NULL,
  "source_sheet" text NOT NULL,
  CONSTRAINT "import_field_mappings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id"),
  CONSTRAINT "import_field_mappings_dataset_id_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "public"."datasets"("id")
);
--> statement-breakpoint
INSERT INTO "organizations" ("key", "name", "synthetic") VALUES
  ('plu-dev', 'PLU Development', true),
  ('isolation-lab', 'Isolation Test', true)
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
ALTER TABLE "datasets" DROP CONSTRAINT "datasets_key_unique";
--> statement-breakpoint
ALTER TABLE "datasets" ADD COLUMN "organization_id" uuid;
--> statement-breakpoint
ALTER TABLE "formulas" DROP CONSTRAINT "formulas_key_unique";
--> statement-breakpoint
ALTER TABLE "formulas" ADD COLUMN "organization_id" uuid;
--> statement-breakpoint
ALTER TABLE "page_configs" DROP CONSTRAINT "page_configs_page_key_unique";
--> statement-breakpoint
ALTER TABLE "page_configs" ADD COLUMN "organization_id" uuid;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "organization_id" uuid;
--> statement-breakpoint
ALTER TABLE "import_batches" ADD COLUMN "organization_id" uuid;
--> statement-breakpoint
ALTER TABLE "audit_events" ADD COLUMN "organization_id" uuid;
--> statement-breakpoint
UPDATE "datasets" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "key" = 'plu-dev') WHERE "organization_id" IS NULL;
--> statement-breakpoint
UPDATE "formulas" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "key" = 'plu-dev') WHERE "organization_id" IS NULL;
--> statement-breakpoint
UPDATE "page_configs" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "key" = 'plu-dev') WHERE "organization_id" IS NULL;
--> statement-breakpoint
UPDATE "sales_invoices" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "key" = 'plu-dev') WHERE "organization_id" IS NULL;
--> statement-breakpoint
UPDATE "import_batches" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "key" = 'plu-dev') WHERE "organization_id" IS NULL;
--> statement-breakpoint
UPDATE "audit_events" SET "organization_id" = (SELECT "id" FROM "organizations" WHERE "key" = 'plu-dev') WHERE "organization_id" IS NULL;
--> statement-breakpoint
ALTER TABLE "datasets" ALTER COLUMN "organization_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "datasets" ALTER COLUMN "organization_id" SET DEFAULT app_current_org();
--> statement-breakpoint
ALTER TABLE "datasets" ADD CONSTRAINT "datasets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id");
--> statement-breakpoint
CREATE UNIQUE INDEX "datasets_org_key" ON "datasets" USING btree ("organization_id","key");
--> statement-breakpoint
ALTER TABLE "formulas" ALTER COLUMN "organization_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "formulas" ALTER COLUMN "organization_id" SET DEFAULT app_current_org();
--> statement-breakpoint
ALTER TABLE "formulas" ADD CONSTRAINT "formulas_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id");
--> statement-breakpoint
CREATE UNIQUE INDEX "formulas_org_key" ON "formulas" USING btree ("organization_id","key");
--> statement-breakpoint
ALTER TABLE "page_configs" ALTER COLUMN "organization_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "page_configs" ALTER COLUMN "organization_id" SET DEFAULT app_current_org();
--> statement-breakpoint
ALTER TABLE "page_configs" ADD CONSTRAINT "page_configs_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id");
--> statement-breakpoint
CREATE UNIQUE INDEX "page_configs_org_key" ON "page_configs" USING btree ("organization_id","page_key");
--> statement-breakpoint
ALTER TABLE "sales_invoices" ALTER COLUMN "organization_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ALTER COLUMN "organization_id" SET DEFAULT app_current_org();
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id");
--> statement-breakpoint
CREATE INDEX "sales_invoices_org_department_invoice" ON "sales_invoices" USING btree ("organization_id","department","invoice_number");
--> statement-breakpoint
ALTER TABLE "import_batches" ALTER COLUMN "organization_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "import_batches" ALTER COLUMN "organization_id" SET DEFAULT app_current_org();
--> statement-breakpoint
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id");
--> statement-breakpoint
ALTER TABLE "audit_events" ALTER COLUMN "organization_id" SET DEFAULT app_current_org();
--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id");
--> statement-breakpoint
INSERT INTO "departments" ("organization_id", "key", "name")
SELECT o."id", d."key", d."name"
FROM "organizations" o
CROSS JOIN (VALUES ('flowers', 'Flowers'), ('events', 'Events')) AS d("key", "name")
WHERE NOT EXISTS (
  SELECT 1 FROM "departments" existing
  WHERE existing."organization_id" = o."id" AND existing."key" = d."key"
);
--> statement-breakpoint
INSERT INTO "brand_settings" ("organization_id", "product_name", "attribution", "name_legally_cleared")
SELECT "id", 'PLU', 'Powered by Scortech', false FROM "organizations"
ON CONFLICT ("organization_id") DO NOTHING;
--> statement-breakpoint
INSERT INTO "roles" ("code") VALUES
  ('owner'),
  ('finance'),
  ('sales'),
  ('marketing'),
  ('manager'),
  ('customer_support'),
  ('employee'),
  ('platform_administrator')
ON CONFLICT ("code") DO NOTHING;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN "roles" r ON true
JOIN (VALUES
  ('owner', 'dashboard', 'read'),
  ('owner', 'finance.invoices', 'read'),
  ('owner', 'finance.invoices', 'write'),
  ('owner', 'finance.invoices', 'export'),
  ('owner', 'studio', 'read'),
  ('owner', 'studio', 'write'),
  ('owner', 'import', 'commit'),
  ('owner', 'formula', 'publish'),
  ('finance', 'dashboard', 'read'),
  ('finance', 'finance.invoices', 'read'),
  ('finance', 'finance.invoices', 'write'),
  ('finance', 'finance.invoices', 'export'),
  ('finance', 'import', 'commit'),
  ('sales', 'dashboard', 'read'),
  ('marketing', 'dashboard', 'read'),
  ('manager', 'dashboard', 'read'),
  ('customer_support', 'dashboard', 'read'),
  ('employee', 'dashboard', 'read')
) AS g(role_code, resource, action) ON g.role_code = r."code"
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT NULL, r."id", 'platform.dashboard', 'read'
FROM "roles" r
WHERE r."code" = 'platform_administrator'
  AND NOT EXISTS (
    SELECT 1 FROM "permission_grants" existing
    WHERE existing."organization_id" IS NULL
      AND existing."role_id" = r."id"
      AND existing."resource" = 'platform.dashboard'
      AND existing."action" = 'read'
  );
--> statement-breakpoint
INSERT INTO "organization_memberships" ("organization_id", "user_id")
SELECT o."id", u."id"
FROM "users" u
CROSS JOIN "organizations" o
WHERE o."key" = 'plu-dev'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "employees" ("organization_id", "user_id", "display_name", "confidential")
SELECT m."organization_id", u."id", u."name", false
FROM "users" u
JOIN "organization_memberships" m ON m."user_id" = u."id"
WHERE NOT EXISTS (
  SELECT 1 FROM "employees" e
  WHERE e."user_id" = u."id" AND e."organization_id" = m."organization_id"
);
--> statement-breakpoint
INSERT INTO "import_field_mappings" (
  "organization_id", "dataset_id", "canonical_field_key", "source_header", "source_column", "source_workbook", "source_sheet"
)
SELECT d."organization_id", d."id", m.field_key, m.source_header, m.source_column,
  'P&L — Finance Operations — LIVE.xlsx',
  'Ossos Flowers Import — LIVE and Ossos Events Import — LIVE'
FROM "datasets" d
JOIN (VALUES
  ('invoice_number', 'Invoice Number', 'A'),
  ('lead_id', 'Lead ID', 'B'),
  ('order_date', 'Order Date', 'C'),
  ('subtotal', 'subtotal', 'D'),
  ('total_discount', 'total_discount', 'E'),
  ('delivery_customer_charge', 'delivery_cost (customer charge)', 'F'),
  ('amount', 'amount', 'G'),
  ('material_packaging_cost', 'total_cost (materials + packaging)', 'H'),
  ('ososs_provisional_net_profit', 'net_profit (Ososs provisional)', 'I'),
  ('ososs_customer_id', 'Ossos Customer ID', 'J'),
  ('duplicate_count', 'Duplicate count (Auto)', 'K'),
  ('calculated_gp', 'Calculated GP (Auto)', 'L'),
  ('exception_status', 'Exception / Review (Auto)', 'M'),
  ('actual_delivery_expense', 'Actual delivery expense', 'N'),
  ('other_direct_expenses', 'Other direct expenses', 'O')
) AS m(field_key, source_header, source_column) ON true
WHERE d."key" = 'sales_invoice'
  AND NOT EXISTS (
    SELECT 1 FROM "import_field_mappings" existing
    WHERE existing."dataset_id" = d."id" AND existing."canonical_field_key" = m.field_key
  );
--> statement-breakpoint
INSERT INTO "external_source_references" (
  "organization_id", "dataset_key", "record_id", "source_label", "canonical_field_key", "external_value"
)
SELECT "organization_id", 'sales_invoice', "id", 'Ossos Customer ID', 'ososs_customer_id', "ososs_customer_id"
FROM "sales_invoices"
WHERE "ososs_customer_id" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "external_source_references" existing
    WHERE existing."record_id" = "sales_invoices"."id" AND existing."canonical_field_key" = 'ososs_customer_id'
  );
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_user_access(p_user uuid)
RETURNS TABLE (
  organization_id uuid,
  organization_name text,
  synthetic boolean,
  role_code text,
  resource text,
  action text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT m.organization_id, o.name, o.synthetic, r.code, g.resource, g.action
  FROM organization_memberships m
  JOIN organizations o ON o.id = m.organization_id
  JOIN user_roles ur ON ur.user_id = m.user_id
  JOIN roles r ON r.id = ur.role_id
  JOIN permission_grants g ON g.role_id = r.id AND g.organization_id = m.organization_id
  WHERE m.user_id = p_user
  UNION ALL
  SELECT NULL::uuid, NULL::text, NULL::boolean, r.code, g.resource, g.action
  FROM user_roles ur
  JOIN roles r ON r.id = ur.role_id
  JOIN permission_grants g ON g.role_id = r.id AND g.organization_id IS NULL
  WHERE ur.user_id = p_user AND r.code = 'platform_administrator'
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_user_access(uuid) FROM PUBLIC;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_organization_id(p_key text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT id FROM organizations WHERE key = p_key $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_organization_id(text) FROM PUBLIC;
--> statement-breakpoint
DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'datasets', 'formulas', 'page_configs', 'sales_invoices', 'import_batches',
    'organization_memberships', 'departments', 'employees', 'brand_settings',
    'external_source_references', 'import_field_mappings'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', table_name);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', table_name);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org())',
      table_name
    );
  END LOOP;
END $$;
--> statement-breakpoint
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "organizations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "organizations";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "organizations"
  USING (id = app_current_org())
  WITH CHECK (id = app_current_org());
--> statement-breakpoint
ALTER TABLE "permission_grants" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "permission_grants" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "permission_grants";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "permission_grants"
  USING (organization_id IS NULL OR organization_id = app_current_org())
  WITH CHECK (organization_id IS NOT NULL AND organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "audit_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "audit_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "audit_events";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "audit_events"
  USING (organization_id = app_current_org())
  WITH CHECK (organization_id IS NULL OR organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "fields" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "fields" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "fields";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "fields"
  USING (EXISTS (SELECT 1 FROM "datasets" d WHERE d.id = "fields"."dataset_id" AND d.organization_id = app_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM "datasets" d WHERE d.id = "fields"."dataset_id" AND d.organization_id = app_current_org()));
--> statement-breakpoint
ALTER TABLE "formula_versions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "formula_versions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "formula_versions";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "formula_versions"
  USING (EXISTS (SELECT 1 FROM "formulas" f WHERE f.id = "formula_versions"."formula_id" AND f.organization_id = app_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM "formulas" f WHERE f.id = "formula_versions"."formula_id" AND f.organization_id = app_current_org()));
--> statement-breakpoint
ALTER TABLE "formula_dependencies" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "formula_dependencies" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "formula_dependencies";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "formula_dependencies"
  USING (EXISTS (
    SELECT 1 FROM "formula_versions" v
    JOIN "formulas" f ON f.id = v.formula_id
    WHERE v.id = "formula_dependencies"."version_id" AND f.organization_id = app_current_org()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM "formula_versions" v
    JOIN "formulas" f ON f.id = v.formula_id
    WHERE v.id = "formula_dependencies"."version_id" AND f.organization_id = app_current_org()
  ));
--> statement-breakpoint
ALTER TABLE "formula_test_cases" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "formula_test_cases" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "formula_test_cases";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "formula_test_cases"
  USING (EXISTS (SELECT 1 FROM "formulas" f WHERE f.id = "formula_test_cases"."formula_id" AND f.organization_id = app_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM "formulas" f WHERE f.id = "formula_test_cases"."formula_id" AND f.organization_id = app_current_org()));
--> statement-breakpoint
ALTER TABLE "formula_test_results" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "formula_test_results" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "formula_test_results";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "formula_test_results"
  USING (EXISTS (
    SELECT 1 FROM "formula_test_cases" c
    JOIN "formulas" f ON f.id = c.formula_id
    WHERE c.id = "formula_test_results"."test_case_id" AND f.organization_id = app_current_org()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM "formula_test_cases" c
    JOIN "formulas" f ON f.id = c.formula_id
    WHERE c.id = "formula_test_results"."test_case_id" AND f.organization_id = app_current_org()
  ));
--> statement-breakpoint
ALTER TABLE "current_calculations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "current_calculations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "current_calculations";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "current_calculations"
  USING (EXISTS (SELECT 1 FROM "sales_invoices" i WHERE i.id = "current_calculations"."invoice_id" AND i.organization_id = app_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM "sales_invoices" i WHERE i.id = "current_calculations"."invoice_id" AND i.organization_id = app_current_org()));
--> statement-breakpoint
ALTER TABLE "calculation_snapshots" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "calculation_snapshots" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "calculation_snapshots";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "calculation_snapshots"
  USING (EXISTS (SELECT 1 FROM "sales_invoices" i WHERE i.id = "calculation_snapshots"."invoice_id" AND i.organization_id = app_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM "sales_invoices" i WHERE i.id = "calculation_snapshots"."invoice_id" AND i.organization_id = app_current_org()));
--> statement-breakpoint
ALTER TABLE "import_batch_rows" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "import_batch_rows" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "import_batch_rows";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "import_batch_rows"
  USING (EXISTS (SELECT 1 FROM "import_batches" b WHERE b.id = "import_batch_rows"."batch_id" AND b.organization_id = app_current_org()))
  WITH CHECK (EXISTS (SELECT 1 FROM "import_batches" b WHERE b.id = "import_batch_rows"."batch_id" AND b.organization_id = app_current_org()));
--> statement-breakpoint
DO $$
BEGIN
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO plu_app', current_database());
END $$;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO plu_app;
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO plu_app;
--> statement-breakpoint
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO plu_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_current_org() TO plu_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_user_access(uuid) TO plu_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_organization_id(text) TO plu_app;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO plu_app;
