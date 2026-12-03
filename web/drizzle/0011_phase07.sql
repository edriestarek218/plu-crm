ALTER TABLE "jobs" ADD COLUMN "max_attempts" integer DEFAULT 5 NOT NULL;
--> statement-breakpoint
ALTER TABLE "jobs" ADD COLUMN "fence_token" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "source_system" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "customer_id" uuid;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "crm_lead_id" uuid;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "invoice_date" text;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "execution_date" text;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "financial_completion_on" date;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "review_state" text DEFAULT 'awaiting_finance_review' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "period_assignment" text DEFAULT 'pending_approval' NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "reporting_period" text;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "record_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "field_values" ADD COLUMN "record_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_lead_org_fk" FOREIGN KEY ("crm_lead_id", "organization_id") REFERENCES "leads" ("id", "organization_id");
--> statement-breakpoint
CREATE INDEX "sales_invoices_org_lead_ref" ON "sales_invoices" ("organization_id", "lead_id");
--> statement-breakpoint
CREATE INDEX "sales_invoices_org_customer" ON "sales_invoices" ("organization_id", "customer_id");
--> statement-breakpoint
CREATE INDEX "sales_invoices_org_review" ON "sales_invoices" ("organization_id", "review_state");
--> statement-breakpoint
CREATE INDEX "sales_invoices_org_batch" ON "sales_invoices" ("organization_id", "import_batch_id");
--> statement-breakpoint
CREATE TABLE "chocolate_sales_lines" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL REFERENCES "organizations" ("id"),
  "department" text DEFAULT 'Chocolate' NOT NULL,
  "invoice_number" text NOT NULL,
  "sales_invoice_id" uuid,
  "lead_reference" text,
  "product_name" text DEFAULT '' NOT NULL,
  "quantity" numeric(18, 4),
  "net_sales" numeric(18, 4),
  "salesperson" text DEFAULT '' NOT NULL,
  "external_line_key" text NOT NULL,
  "import_batch_id" uuid,
  "source_sheet" text DEFAULT '' NOT NULL,
  "source_row" integer,
  "record_version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "chocolate_lines_identity" ON "chocolate_sales_lines" ("organization_id", "department", "invoice_number", "external_line_key");
--> statement-breakpoint
CREATE INDEX "chocolate_lines_invoice" ON "chocolate_sales_lines" ("organization_id", "invoice_number");
--> statement-breakpoint
CREATE INDEX "chocolate_lines_header" ON "chocolate_sales_lines" ("organization_id", "sales_invoice_id");
--> statement-breakpoint
CREATE TABLE "expected_invoices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL REFERENCES "organizations" ("id"),
  "department" text NOT NULL,
  "expected_reference" text NOT NULL,
  "lead_reference" text,
  "salesperson" text DEFAULT '' NOT NULL,
  "expected_amount" numeric(18, 4),
  "expected_on" date,
  "manager_approval_reference" text,
  "imported_match_count" integer,
  "source_system" text DEFAULT '' NOT NULL,
  "source_sheet" text DEFAULT '' NOT NULL,
  "source_row" integer,
  "record_version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "expected_invoices_identity" ON "expected_invoices" ("organization_id", "department", "expected_reference");
--> statement-breakpoint
CREATE INDEX "expected_invoices_lead" ON "expected_invoices" ("organization_id", "lead_reference");
--> statement-breakpoint
CREATE TABLE "reconciliation_cases" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL REFERENCES "organizations" ("id"),
  "expected_invoice_id" uuid NOT NULL REFERENCES "expected_invoices" ("id") ON DELETE CASCADE,
  "sales_invoice_id" uuid,
  "state" text NOT NULL,
  "match_count" integer DEFAULT 0 NOT NULL,
  "match_basis" text DEFAULT 'department+invoice_reference' NOT NULL,
  "expected_amount" numeric(18, 4),
  "imported_amount" numeric(18, 4),
  "notes" text DEFAULT '' NOT NULL,
  "reviewer_id" uuid,
  "record_version" integer DEFAULT 1 NOT NULL,
  "resolved_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "reconciliation_cases_expected" ON "reconciliation_cases" ("organization_id", "expected_invoice_id");
--> statement-breakpoint
CREATE INDEX "reconciliation_cases_state" ON "reconciliation_cases" ("organization_id", "state");
--> statement-breakpoint
CREATE INDEX "reconciliation_cases_invoice" ON "reconciliation_cases" ("organization_id", "sales_invoice_id");
--> statement-breakpoint
CREATE TABLE "finance_exceptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL REFERENCES "organizations" ("id"),
  "invoice_id" uuid REFERENCES "sales_invoices" ("id") ON DELETE CASCADE,
  "expected_invoice_id" uuid,
  "category" text NOT NULL,
  "severity" text DEFAULT 'review' NOT NULL,
  "source_rule" text NOT NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "assigned_to" uuid,
  "resolution_notes" text DEFAULT '' NOT NULL,
  "detected_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone,
  "record_version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "finance_exceptions_invoice_category" ON "finance_exceptions" ("organization_id", "invoice_id", "category");
--> statement-breakpoint
CREATE INDEX "finance_exceptions_status" ON "finance_exceptions" ("organization_id", "status", "category");
--> statement-breakpoint
CREATE INDEX "finance_exceptions_detected" ON "finance_exceptions" ("organization_id", "detected_at");
--> statement-breakpoint
CREATE TABLE "finance_exception_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL REFERENCES "organizations" ("id"),
  "exception_id" uuid NOT NULL REFERENCES "finance_exceptions" ("id") ON DELETE CASCADE,
  "actor_id" uuid,
  "action" text NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "finance_exception_events_exception" ON "finance_exception_events" ("exception_id", "created_at");
--> statement-breakpoint
CREATE TABLE "finance_approvals" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL REFERENCES "organizations" ("id"),
  "subject_type" text NOT NULL,
  "subject_id" uuid NOT NULL,
  "action" text NOT NULL,
  "state" text NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "rejection_reason" text DEFAULT '' NOT NULL,
  "reopen_reason" text DEFAULT '' NOT NULL,
  "reviewer_id" uuid,
  "record_version" integer NOT NULL,
  "formula_versions" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "input_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "result_snapshot" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "reporting_period" text,
  "supersedes_id" uuid,
  "idempotency_key" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "finance_approvals_subject" ON "finance_approvals" ("organization_id", "subject_type", "subject_id", "created_at");
--> statement-breakpoint
CREATE INDEX "finance_approvals_created" ON "finance_approvals" ("organization_id", "created_at");
--> statement-breakpoint
CREATE UNIQUE INDEX "finance_approvals_idempotency" ON "finance_approvals" ("organization_id", "reviewer_id", "idempotency_key") WHERE "idempotency_key" <> '';
--> statement-breakpoint
ALTER TABLE "chocolate_sales_lines" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "chocolate_sales_lines" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "chocolate_sales_lines" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "expected_invoices" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "expected_invoices" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "expected_invoices" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "reconciliation_cases" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "reconciliation_cases" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "reconciliation_cases" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "finance_exceptions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "finance_exceptions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "finance_exceptions" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "finance_exception_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "finance_exception_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "finance_exception_events" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "finance_approvals" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "finance_approvals" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "finance_approvals" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "chocolate_sales_lines", "expected_invoices", "reconciliation_cases", "finance_exceptions", "finance_exception_events", "finance_approvals" TO plu_app;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'finance.invoices', 'import'),
  ('owner', 'finance.costs', 'read'),
  ('owner', 'finance.costs', 'write'),
  ('owner', 'finance.gross_profit', 'read'),
  ('owner', 'finance.exceptions', 'read'),
  ('owner', 'finance.exceptions', 'assign'),
  ('owner', 'finance.exceptions', 'resolve'),
  ('owner', 'finance.reconciliation', 'read'),
  ('owner', 'finance.reconciliation', 'write'),
  ('owner', 'finance.review', 'write'),
  ('owner', 'finance.approval', 'write'),
  ('owner', 'finance.analytics', 'read'),
  ('owner', 'finance.calculations', 'configure'),
  ('finance', 'finance.invoices', 'import'),
  ('finance', 'finance.costs', 'read'),
  ('finance', 'finance.costs', 'write'),
  ('finance', 'finance.gross_profit', 'read'),
  ('finance', 'finance.exceptions', 'read'),
  ('finance', 'finance.exceptions', 'assign'),
  ('finance', 'finance.exceptions', 'resolve'),
  ('finance', 'finance.reconciliation', 'read'),
  ('finance', 'finance.reconciliation', 'write'),
  ('finance', 'finance.review', 'write'),
  ('finance', 'finance.approval', 'write'),
  ('finance', 'finance.analytics', 'read')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT o."id", d.key, d.name, d.name_ar
FROM "organizations" o
JOIN (VALUES
  ('chocolate_sales_line', 'Chocolate sales lines', 'بنود مبيعات الشوكولاتة'),
  ('expected_invoice', 'Expected invoices', 'الفواتير المتوقعة')
) AS d(key, name, name_ar) ON true
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "fields" ("dataset_id", "key", "data_type", "source_kind", "label", "label_ar", "description", "sort_order", "required", "read_only", "protected")
SELECT d."id", f.key, f.data_type, f.source_kind, f.label, f.label_ar, f.description, f.sort_order, f.required, f.read_only, f.protected
FROM "datasets" d
JOIN (VALUES
  ('chocolate_sales_line', 'invoice_number', 'text', 'imported', 'Invoice Number', 'رقم الفاتورة', 'Ososs Chocolate Import — LIVE column A. Stored as text.', 10, true, false, true),
  ('chocolate_sales_line', 'lead_id', 'text', 'imported', 'Lead ID', 'رقم الفرصة', 'Ososs Chocolate Import — LIVE column B.', 20, false, false, false),
  ('chocolate_sales_line', 'product_name', 'text', 'imported', 'Product Name', 'اسم المنتج', 'Ososs Chocolate Import — LIVE column C.', 30, false, false, false),
  ('chocolate_sales_line', 'quantity', 'decimal', 'imported', 'Quantity', 'الكمية', 'Ososs Chocolate Import — LIVE column D. Blank stays blank.', 40, false, false, false),
  ('chocolate_sales_line', 'net_sales', 'decimal', 'imported', 'Net Sales EGP', 'صافي المبيعات', 'Ososs Chocolate Import — LIVE column E. Not multiplied by quantity in this application.', 50, false, false, false),
  ('chocolate_sales_line', 'salesperson', 'text', 'imported', 'Salesperson', 'مندوب المبيعات', 'Ososs Chocolate Import — LIVE column F.', 60, false, false, false),
  ('expected_invoice', 'department', 'text', 'imported', 'Department', 'القسم', 'Missing Invoice Control — LIVE column C.', 10, true, false, true),
  ('expected_invoice', 'expected_reference', 'text', 'imported', 'Invoice', 'مرجع الفاتورة المتوقعة', 'Missing Invoice Control — LIVE column A. Explicit expected record, not inferred from absence.', 20, true, false, true),
  ('expected_invoice', 'lead_reference', 'text', 'imported', 'Lead ID', 'رقم الفرصة', 'Missing Invoice Control — LIVE column B. Not used as an automatic match key.', 30, false, false, false),
  ('expected_invoice', 'salesperson', 'text', 'imported', 'Salesperson', 'مندوب المبيعات', 'Missing Invoice Control — LIVE column D.', 40, false, false, false),
  ('expected_invoice', 'expected_amount', 'decimal', 'imported', 'Sales Value', 'قيمة المبيعات المتوقعة', 'Missing Invoice Control — LIVE column E.', 50, false, false, false),
  ('expected_invoice', 'manager_approval_reference', 'text', 'imported', 'Manager Approval (Legacy — not required)', 'موافقة المدير (قديمة وغير مطلوبة)', 'Column F. Stored as a reference. It does not approve the invoice.', 60, false, false, false),
  ('expected_invoice', 'imported_match_count', 'integer', 'imported', 'Ossos Match Count', 'عدد المطابقة المستورد', 'Column G. Imported evidence. A count of one is not financial approval.', 70, false, true, true)
) AS f(dataset_key, key, data_type, source_kind, label, label_ar, description, sort_order, required, read_only, protected)
  ON f.dataset_key = d."key"
WHERE NOT EXISTS (
  SELECT 1 FROM "fields" existing WHERE existing."dataset_id" = d."id" AND existing."key" = f.key
);
