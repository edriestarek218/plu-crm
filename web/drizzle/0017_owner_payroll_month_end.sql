CREATE TABLE IF NOT EXISTS "owner_payroll_rows" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL REFERENCES "organizations" ("id"),
  "employee_id" uuid REFERENCES "employees" ("id"),
  "period_month" date NOT NULL,
  "department" text NOT NULL DEFAULT '',
  "employee_name" text NOT NULL,
  "role_label" text NOT NULL DEFAULT '',
  "salary_payable" numeric(18, 4),
  "approved_additions" numeric(18, 4),
  "approved_deductions" numeric(18, 4),
  "sales_variable_pay" numeric(18, 4),
  "backend_bonus" numeric(18, 4),
  "final_payroll" numeric(18, 4),
  "month_locked" text NOT NULL DEFAULT '',
  "incentive_verified" text NOT NULL DEFAULT '',
  "owner_approval" text NOT NULL DEFAULT '',
  "payroll_status" text NOT NULL DEFAULT '',
  "transfer_date" date,
  "transfer_reference" text NOT NULL DEFAULT '',
  "notes" text NOT NULL DEFAULT '',
  "source_workbook" text NOT NULL DEFAULT '',
  "source_sheet" text NOT NULL DEFAULT '',
  "source_row" integer,
  "import_batch_id" uuid,
  "validation_status" text NOT NULL DEFAULT 'valid',
  "record_version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "owner_payroll_identity"
  ON "owner_payroll_rows" ("organization_id", "period_month", "department", "employee_name");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "owner_payroll_org_month"
  ON "owner_payroll_rows" ("organization_id", "period_month");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "owner_payroll_org_employee"
  ON "owner_payroll_rows" ("organization_id", "employee_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "owner_payroll_org_status"
  ON "owner_payroll_rows" ("organization_id", "payroll_status");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "owner_month_end_rows" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL REFERENCES "organizations" ("id"),
  "period_month" date NOT NULL,
  "department" text NOT NULL,
  "target_egp" numeric(18, 4),
  "verified_revenue_egp" numeric(18, 4),
  "achievement_pct" numeric(18, 8),
  "commissionable_gp_egp" numeric(18, 4),
  "kpi_score_pct" numeric(18, 8),
  "kpi_reward_egp" numeric(18, 4),
  "sales_commission_egp" numeric(18, 4),
  "total_variable_pay_egp" numeric(18, 4),
  "post_incentive_net_profit_egp" numeric(18, 4),
  "post_incentive_margin_pct" numeric(18, 8),
  "owner_approved_source" text NOT NULL DEFAULT '',
  "control_status" text NOT NULL DEFAULT '',
  "month_locked" text NOT NULL DEFAULT '',
  "source_workbook" text NOT NULL DEFAULT '',
  "source_sheet" text NOT NULL DEFAULT '',
  "source_row" integer,
  "import_batch_id" uuid,
  "value_provenance" text NOT NULL DEFAULT 'imported_source',
  "record_version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "owner_month_end_identity"
  ON "owner_month_end_rows" ("organization_id", "period_month", "department");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "owner_month_end_org_month"
  ON "owner_month_end_rows" ("organization_id", "period_month");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "import_quarantine_rows" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL REFERENCES "organizations" ("id"),
  "import_batch_id" uuid,
  "source_workbook" text NOT NULL DEFAULT '',
  "source_sheet" text NOT NULL DEFAULT '',
  "source_row" integer,
  "entity_hint" text NOT NULL DEFAULT '',
  "payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "reason" text NOT NULL DEFAULT '',
  "status" text NOT NULL DEFAULT 'quarantined',
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "import_quarantine_org_batch"
  ON "import_quarantine_rows" ("organization_id", "import_batch_id");
--> statement-breakpoint
ALTER TABLE "chocolate_sales_lines"
  ADD COLUMN IF NOT EXISTS "line_total" numeric(18, 4);
--> statement-breakpoint
ALTER TABLE "chocolate_sales_lines"
  ADD COLUMN IF NOT EXISTS "boxes_trays_revenue" numeric(18, 4);
--> statement-breakpoint
ALTER TABLE "owner_payroll_rows" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "owner_payroll_rows" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "owner_payroll_rows" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "owner_month_end_rows" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "owner_month_end_rows" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "owner_month_end_rows" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "import_quarantine_rows" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "import_quarantine_rows" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "import_quarantine_rows" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "owner_payroll_rows", "owner_month_end_rows", "import_quarantine_rows" TO plu_app;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'owner.payroll', 'read'),
  ('owner', 'owner.payroll', 'write'),
  ('owner', 'owner.payroll', 'import'),
  ('owner', 'owner.payroll', 'export'),
  ('owner', 'owner.month_end', 'read'),
  ('owner', 'owner.month_end', 'write'),
  ('owner', 'owner.month_end', 'import')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT o."id", d.key, d.name, d.name_ar
FROM "organizations" o
JOIN (VALUES
  ('owner_payroll', 'Owner payroll', 'رواتب المالك'),
  ('owner_month_end', 'Owner month-end', 'إقفال الشهر')
) AS d(key, name, name_ar) ON true
ON CONFLICT ("organization_id", "key") DO NOTHING;
