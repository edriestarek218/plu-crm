CREATE TABLE "external_order_refs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "source_system" text NOT NULL,
  "external_order_id" text NOT NULL,
  "customer_id" uuid,
  "lead_id" uuid,
  "department" text DEFAULT '' NOT NULL,
  "order_date" date,
  "authorized_value" numeric(18, 4),
  "order_status" text DEFAULT 'requested' NOT NULL,
  "execution_status" text DEFAULT '' NOT NULL,
  "invoice_reference" text DEFAULT '' NOT NULL,
  "source_version" text DEFAULT '' NOT NULL,
  "authoritative" boolean DEFAULT false NOT NULL,
  "last_synced_at" timestamp with time zone,
  "created_by" uuid,
  "record_version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "external_order_refs_identity" ON "external_order_refs" ("organization_id", "source_system", "external_order_id");
--> statement-breakpoint
CREATE INDEX "external_order_refs_lead" ON "external_order_refs" ("organization_id", "lead_id");
--> statement-breakpoint
CREATE INDEX "external_order_refs_customer" ON "external_order_refs" ("organization_id", "customer_id");
--> statement-breakpoint
CREATE INDEX "external_order_refs_department" ON "external_order_refs" ("organization_id", "department");
--> statement-breakpoint
CREATE TABLE "operational_evidence" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "department" text DEFAULT '' NOT NULL,
  "employee_id" uuid,
  "customer_id" uuid,
  "lead_id" uuid,
  "external_order_ref_id" uuid,
  "evidence_type" text NOT NULL,
  "occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
  "notes" text DEFAULT '' NOT NULL,
  "reviewer_id" uuid,
  "review_outcome" text DEFAULT '' NOT NULL,
  "record_version" integer DEFAULT 1 NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "operational_evidence_lookup" ON "operational_evidence" ("organization_id", "department", "occurred_at");
--> statement-breakpoint
CREATE TABLE "operational_handovers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "department" text DEFAULT '' NOT NULL,
  "lead_id" uuid,
  "external_order_ref_id" uuid,
  "handover_status" text DEFAULT 'pending' NOT NULL,
  "evidence_note" text DEFAULT '' NOT NULL,
  "completed_at" timestamp with time zone,
  "actor_id" uuid,
  "record_version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "operational_handovers_status" ON "operational_handovers" ("organization_id", "handover_status");
--> statement-breakpoint
CREATE TABLE "sales_targets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "scope" text NOT NULL,
  "employee_id" uuid,
  "department" text DEFAULT '' NOT NULL,
  "period_label" text NOT NULL,
  "target_type" text NOT NULL,
  "target_value" numeric(18, 4) NOT NULL,
  "version" integer DEFAULT 1 NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "record_version" integer DEFAULT 1 NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "sales_targets_version" ON "sales_targets" ("organization_id", "scope", "department", "period_label", "target_type", "version", "employee_id") NULLS NOT DISTINCT;
--> statement-breakpoint
CREATE TABLE "integration_outbox" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "event_type" text NOT NULL,
  "source_application" text DEFAULT 'plu' NOT NULL,
  "entity_type" text NOT NULL,
  "entity_id" uuid NOT NULL,
  "entity_version" integer NOT NULL,
  "correlation_id" text NOT NULL,
  "dedup_key" text NOT NULL,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "integration_outbox_dedup" ON "integration_outbox" ("organization_id", "dedup_key");
--> statement-breakpoint
ALTER TABLE "external_order_refs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "external_order_refs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "external_order_refs" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "operational_evidence" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "operational_evidence" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "operational_evidence" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "operational_handovers" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "operational_handovers" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "operational_handovers" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "sales_targets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "sales_targets" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "sales_targets" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "integration_outbox" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "integration_outbox" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "integration_outbox" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "external_order_refs", "operational_evidence", "operational_handovers", "sales_targets", "integration_outbox" TO plu_app;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT o."id", 'external_order_ref', 'External order references', 'مراجع الطلبات الخارجية'
FROM "organizations" o
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "fields" ("dataset_id", "key", "data_type", "source_kind", "label", "label_ar", "description", "sort_order", "required", "read_only", "protected")
SELECT d."id", f.key, f.data_type, f.source_kind, f.label, f.label_ar, f.description, f.sort_order, f.required, f.read_only, f.protected
FROM "datasets" d
JOIN (VALUES
  ('source_system', 'text', 'imported', 'Source system', 'نظام المصدر', 'Provider-independent source application.', 10, true, false, true),
  ('external_order_id', 'text', 'imported', 'External order ID', 'رقم الطلب الخارجي', 'Identity in the source application. PLU does not execute the order.', 20, true, false, true),
  ('department', 'text', 'imported', 'Department', 'القسم', 'Department label from the source. Not a separate customer system.', 30, false, false, false),
  ('order_date', 'date', 'imported', 'Order date', 'تاريخ الطلب', '', 40, false, false, false),
  ('authorized_value', 'decimal', 'imported', 'Authorized value', 'القيمة المعتمدة', 'Stored only when the source supplies it. Not recognized revenue.', 50, false, false, false),
  ('order_status', 'text', 'imported', 'Order status', 'حالة الطلب', 'requested until an authoritative source confirms it.', 60, false, false, false),
  ('execution_status', 'text', 'imported', 'Execution status', 'حالة التنفيذ', 'Operational status. Not a stock movement.', 70, false, false, false),
  ('invoice_reference', 'text', 'imported', 'Invoice reference', 'مرجع الفاتورة', 'Reference only. It does not move a lead to Won.', 80, false, false, false),
  ('source_version', 'text', 'imported', 'Source version', 'إصدار المصدر', '', 90, false, false, false),
  ('authoritative', 'text', 'imported', 'Authoritative', 'مصدر معتمد', 'yes only when the row is an authoritative ERP response.', 100, false, false, false)
) AS f(key, data_type, source_kind, label, label_ar, description, sort_order, required, read_only, protected) ON true
WHERE d."key" = 'external_order_ref'
ON CONFLICT ("dataset_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'sales.operations', 'read'),
  ('owner', 'sales.orders', 'read'),
  ('owner', 'sales.orders', 'write'),
  ('owner', 'sales.evidence', 'read'),
  ('owner', 'sales.evidence', 'write'),
  ('owner', 'sales.targets', 'read'),
  ('owner', 'sales.targets', 'write'),
  ('owner', 'sales.analytics', 'read'),
  ('sales', 'sales.operations', 'read'),
  ('sales', 'sales.orders', 'read'),
  ('sales', 'sales.orders', 'write'),
  ('sales', 'sales.evidence', 'read'),
  ('sales', 'sales.evidence', 'write'),
  ('sales', 'sales.targets', 'read'),
  ('manager', 'sales.operations', 'read'),
  ('manager', 'sales.orders', 'read'),
  ('manager', 'sales.evidence', 'read'),
  ('manager', 'sales.evidence', 'write'),
  ('manager', 'sales.targets', 'read'),
  ('finance', 'sales.orders', 'read'),
  ('employee', 'sales.operations', 'read')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
