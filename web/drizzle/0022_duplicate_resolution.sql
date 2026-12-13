ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "disposition" text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS "disposition_reason" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "disposition_evidence" text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "disposition_by" uuid REFERENCES "users"("id"),
  ADD COLUMN IF NOT EXISTS "disposition_at" timestamptz,
  ADD COLUMN IF NOT EXISTS "superseded_by_invoice_id" uuid REFERENCES "sales_invoices"("id"),
  ADD COLUMN IF NOT EXISTS "source_fingerprint" text,
  ADD COLUMN IF NOT EXISTS "source_imported_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "sales_invoices" DROP CONSTRAINT IF EXISTS "sales_invoices_disposition_check";
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_disposition_check" CHECK ("disposition" IN ('active', 'valid', 'superseded', 'void'));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_invoices_org_disposition" ON "sales_invoices" ("organization_id", "disposition");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sales_invoices_org_fingerprint" ON "sales_invoices" ("organization_id", "department", "invoice_number", "source_fingerprint");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invoice_duplicate_groups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "department" text NOT NULL,
  "invoice_number" text NOT NULL,
  "status" text NOT NULL DEFAULT 'unresolved' CHECK ("status" IN ('unresolved', 'resolved', 'reopened')),
  "member_count" integer NOT NULL DEFAULT 0,
  "effective_count" integer NOT NULL DEFAULT 0,
  "note" text NOT NULL DEFAULT '',
  "resolved_by" uuid REFERENCES "users"("id"),
  "resolved_at" timestamptz,
  "record_version" integer NOT NULL DEFAULT 1,
  "detected_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "invoice_duplicate_groups_key" ON "invoice_duplicate_groups" ("organization_id", "department", "invoice_number");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "invoice_duplicate_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "group_id" uuid NOT NULL REFERENCES "invoice_duplicate_groups"("id") ON DELETE CASCADE,
  "invoice_id" uuid REFERENCES "sales_invoices"("id"),
  "actor_id" uuid REFERENCES "users"("id"),
  "action" text NOT NULL,
  "reason" text NOT NULL DEFAULT '',
  "evidence" text NOT NULL DEFAULT '',
  "before" jsonb,
  "after" jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "invoice_duplicate_events_group" ON "invoice_duplicate_events" ("organization_id", "group_id", "created_at");
--> statement-breakpoint
ALTER TABLE "invoice_duplicate_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoice_duplicate_groups" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "invoice_duplicate_groups";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "invoice_duplicate_groups" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "invoice_duplicate_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "invoice_duplicate_events" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "invoice_duplicate_events";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "invoice_duplicate_events" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "invoice_duplicate_groups", "invoice_duplicate_events" TO plu_app;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'finance.duplicates', 'resolve'),
  ('finance', 'finance.duplicates', 'resolve')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
