CREATE TABLE IF NOT EXISTS "marketing_campaigns" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "code" text NOT NULL,
  "name" text NOT NULL,
  "channel" text NOT NULL DEFAULT '',
  "paid" boolean NOT NULL DEFAULT true,
  "department" text NOT NULL DEFAULT '',
  "start_date" date,
  "end_date" date,
  "budget" numeric(18, 4),
  "status" text NOT NULL DEFAULT 'planned' CHECK ("status" IN ('planned', 'running', 'ended')),
  "created_by" uuid REFERENCES "users"("id"),
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CHECK ("end_date" IS NULL OR "start_date" IS NULL OR "end_date" >= "start_date"),
  CHECK ("budget" IS NULL OR "budget" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "marketing_campaigns_code" ON "marketing_campaigns" ("organization_id", "code");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_spend" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "campaign_id" uuid NOT NULL REFERENCES "marketing_campaigns"("id"),
  "month" date NOT NULL CHECK (extract(day FROM "month") = 1),
  "amount" numeric(18, 4) NOT NULL CHECK ("amount" >= 0),
  "evidence" text NOT NULL,
  "entered_by" uuid REFERENCES "users"("id"),
  "finance_verified" boolean NOT NULL DEFAULT false,
  "verified_by" uuid REFERENCES "users"("id"),
  "verified_at" timestamptz,
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "marketing_spend_month" ON "marketing_spend" ("organization_id", "campaign_id", "month");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lead_attributions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "lead_id" uuid NOT NULL REFERENCES "leads"("id"),
  "campaign_id" uuid REFERENCES "marketing_campaigns"("id"),
  "source" text NOT NULL,
  "channel" text NOT NULL DEFAULT '',
  "paid" boolean,
  "evidence" text NOT NULL,
  "verified_by" uuid REFERENCES "users"("id"),
  "verified_at" timestamptz NOT NULL DEFAULT now(),
  "record_version" integer NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lead_attributions_lead" ON "lead_attributions" ("organization_id", "lead_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "partner_cases" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "case_number" text NOT NULL,
  "month" date NOT NULL CHECK (extract(day FROM "month") = 1),
  "partner" text NOT NULL,
  "lead_ref" text NOT NULL DEFAULT '',
  "invoice_ref" text NOT NULL,
  "partner_item" text NOT NULL DEFAULT '',
  "coordination_by" uuid REFERENCES "users"("id"),
  "coordination_at" timestamptz,
  "finance_by" uuid REFERENCES "users"("id"),
  "finance_at" timestamptz,
  "warehouse_by" uuid REFERENCES "users"("id"),
  "warehouse_at" timestamptz,
  "reconciliation_by" uuid REFERENCES "users"("id"),
  "reconciliation_at" timestamptz,
  "exception" text NOT NULL DEFAULT '',
  "exception_resolved_at" timestamptz,
  "evidence" text NOT NULL DEFAULT '',
  "notes" text NOT NULL DEFAULT '',
  "created_by" uuid REFERENCES "users"("id"),
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "partner_cases_number" ON "partner_cases" ("organization_id", "case_number");
--> statement-breakpoint
ALTER TABLE "marketing_campaigns" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_campaigns" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "marketing_campaigns";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "marketing_campaigns" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "marketing_spend" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_spend" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "marketing_spend";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "marketing_spend" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "lead_attributions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "lead_attributions" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "lead_attributions";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "lead_attributions" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "partner_cases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "partner_cases" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "partner_cases";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "partner_cases" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "marketing_campaigns", "marketing_spend", "lead_attributions", "partner_cases" TO plu_app;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'marketing.campaigns', 'read'),
  ('owner', 'marketing.campaigns', 'write'),
  ('owner', 'marketing.spend', 'read'),
  ('owner', 'marketing.spend', 'write'),
  ('owner', 'marketing.spend', 'verify'),
  ('owner', 'marketing.attribution', 'write'),
  ('owner', 'partners.cases', 'read'),
  ('owner', 'partners.cases', 'write'),
  ('owner', 'partners.coordination', 'confirm'),
  ('owner', 'partners.finance', 'confirm'),
  ('owner', 'partners.warehouse', 'confirm'),
  ('finance', 'marketing.campaigns', 'read'),
  ('finance', 'marketing.spend', 'read'),
  ('finance', 'marketing.spend', 'verify'),
  ('finance', 'partners.cases', 'read'),
  ('finance', 'partners.finance', 'confirm'),
  ('marketing', 'marketing.campaigns', 'read'),
  ('marketing', 'marketing.campaigns', 'write'),
  ('marketing', 'marketing.spend', 'read'),
  ('marketing', 'marketing.spend', 'write'),
  ('marketing', 'marketing.attribution', 'write'),
  ('sales_manager', 'marketing.campaigns', 'read'),
  ('sales_manager', 'partners.cases', 'read'),
  ('sales_manager', 'partners.cases', 'write'),
  ('sales_manager', 'partners.coordination', 'confirm'),
  ('operations_manager', 'partners.cases', 'read'),
  ('operations_manager', 'partners.warehouse', 'confirm'),
  ('operations_member', 'partners.cases', 'read'),
  ('operations_member', 'partners.warehouse', 'confirm')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
