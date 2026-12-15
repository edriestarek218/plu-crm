CREATE TABLE IF NOT EXISTS "customer_addresses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "customer_id" uuid NOT NULL,
  "label" text NOT NULL DEFAULT '',
  "line1" text NOT NULL,
  "area" text NOT NULL DEFAULT '',
  "city" text NOT NULL DEFAULT '',
  "governorate" text NOT NULL DEFAULT '',
  "is_default" boolean NOT NULL DEFAULT false,
  "archived_at" timestamptz,
  "created_by" uuid REFERENCES "users"("id"),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "customer_addresses_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers"("id", "organization_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_addresses_customer" ON "customer_addresses" ("organization_id", "customer_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_addresses_one_default" ON "customer_addresses" ("customer_id") WHERE "is_default" AND "archived_at" IS NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer_groups" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "key" text NOT NULL,
  "name" text NOT NULL,
  "archived_at" timestamptz,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_groups_org_key" ON "customer_groups" ("organization_id", "key");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "customer_groups_id_org" ON "customer_groups" ("id", "organization_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "customer_group_members" (
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "customer_id" uuid NOT NULL,
  "group_id" uuid NOT NULL,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("customer_id", "group_id"),
  CONSTRAINT "customer_group_members_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers"("id", "organization_id"),
  CONSTRAINT "customer_group_members_group_org_fk" FOREIGN KEY ("group_id", "organization_id") REFERENCES "customer_groups"("id", "organization_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "customer_group_members_group" ON "customer_group_members" ("organization_id", "group_id");
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "preferred_currency" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN IF NOT EXISTS "merged_into_id" uuid;
--> statement-breakpoint
ALTER TABLE "external_order_refs" ADD COLUMN IF NOT EXISTS "payment_status" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "external_order_refs" ADD COLUMN IF NOT EXISTS "amount_paid" numeric(18, 4) CHECK ("amount_paid" IS NULL OR "amount_paid" >= 0);
--> statement-breakpoint
ALTER TABLE "external_order_refs" ADD COLUMN IF NOT EXISTS "payment_due_on" date;
--> statement-breakpoint
ALTER TABLE "external_order_refs" ADD COLUMN IF NOT EXISTS "delivery_status" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "external_order_refs" ADD COLUMN IF NOT EXISTS "promised_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "external_order_refs" ADD COLUMN IF NOT EXISTS "cancel_reason" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "external_order_refs" ADD COLUMN IF NOT EXISTS "refund_status" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "pipeline_stages" ADD COLUMN IF NOT EXISTS "probability" numeric(5, 2) CHECK ("probability" IS NULL OR ("probability" >= 0 AND "probability" <= 100));
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "probability" numeric(5, 2) CHECK ("probability" IS NULL OR ("probability" >= 0 AND "probability" <= 100));
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "qualified_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN IF NOT EXISTS "qualified_by" uuid REFERENCES "users"("id");
--> statement-breakpoint
ALTER TABLE "customer_addresses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "customer_addresses" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "customer_addresses";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "customer_addresses" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "customer_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "customer_groups" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "customer_groups";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "customer_groups" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "customer_group_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "customer_group_members" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "customer_group_members";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "customer_group_members" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "customer_addresses", "customer_groups", "customer_group_members" TO plu_app;
--> statement-breakpoint
INSERT INTO "customer_groups" ("organization_id", "key", "name")
SELECT o."id", g.key, g.name
FROM "organizations" o
CROSS JOIN (VALUES ('retail', 'Retail'), ('wholesale', 'Wholesale'), ('vip', 'VIP'), ('staff', 'Staff')) AS g(key, name)
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION seed_customer_groups() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO "customer_groups" ("organization_id", "key", "name")
  VALUES (NEW."id", 'retail', 'Retail'), (NEW."id", 'wholesale', 'Wholesale'), (NEW."id", 'vip', 'VIP'), (NEW."id", 'staff', 'Staff')
  ON CONFLICT ("organization_id", "key") DO NOTHING;
  RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS organizations_seed_customer_groups ON "organizations";
--> statement-breakpoint
CREATE TRIGGER organizations_seed_customer_groups AFTER INSERT ON "organizations" FOR EACH ROW EXECUTE FUNCTION seed_customer_groups();
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'crm.pipeline', 'admin'),
  ('sales_manager', 'crm.pipeline', 'admin')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
