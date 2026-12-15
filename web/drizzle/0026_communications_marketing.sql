CREATE TABLE IF NOT EXISTS "message_templates" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "channel" text NOT NULL CHECK ("channel" IN ('whatsapp', 'email')),
  "name" text NOT NULL,
  "language" text NOT NULL,
  "category" text NOT NULL CHECK ("category" IN ('marketing', 'utility', 'authentication')),
  "subject" text NOT NULL DEFAULT '',
  "body" text NOT NULL,
  "status" text NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'submitted', 'approved', 'rejected')),
  "status_note" text NOT NULL DEFAULT '',
  "created_by" uuid REFERENCES "users"("id"),
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "message_templates_id_org" ON "message_templates" ("id", "organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "message_templates_name" ON "message_templates" ("organization_id", "channel", "name", "language");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_audiences" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "name" text NOT NULL,
  "filters" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_by" uuid REFERENCES "users"("id"),
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "marketing_audiences_id_org" ON "marketing_audiences" ("id", "organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "marketing_audiences_name" ON "marketing_audiences" ("organization_id", "name");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "campaign_sends" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "name" text NOT NULL,
  "channel" text NOT NULL CHECK ("channel" IN ('whatsapp', 'email')),
  "template_id" uuid NOT NULL,
  "audience_id" uuid NOT NULL,
  "status" text NOT NULL DEFAULT 'draft' CHECK ("status" IN ('draft', 'queued', 'sending', 'completed', 'failed')),
  "error" text NOT NULL DEFAULT '',
  "recipient_count" integer,
  "job_id" uuid,
  "created_by" uuid REFERENCES "users"("id"),
  "queued_by" uuid REFERENCES "users"("id"),
  "queued_at" timestamptz,
  "finished_at" timestamptz,
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "campaign_sends_template_org_fk" FOREIGN KEY ("template_id", "organization_id") REFERENCES "message_templates"("id", "organization_id"),
  CONSTRAINT "campaign_sends_audience_org_fk" FOREIGN KEY ("audience_id", "organization_id") REFERENCES "marketing_audiences"("id", "organization_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "campaign_sends_id_org" ON "campaign_sends" ("id", "organization_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "campaign_recipients" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "send_id" uuid NOT NULL,
  "customer_id" uuid NOT NULL,
  "status" text NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'skipped')),
  "external_ref" text NOT NULL DEFAULT '',
  "error" text NOT NULL DEFAULT '',
  "sent_at" timestamptz,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "campaign_recipients_send_org_fk" FOREIGN KEY ("send_id", "organization_id") REFERENCES "campaign_sends"("id", "organization_id"),
  CONSTRAINT "campaign_recipients_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers"("id", "organization_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "campaign_recipients_once" ON "campaign_recipients" ("organization_id", "send_id", "customer_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "campaign_recipients_external_ref" ON "campaign_recipients" ("organization_id", "external_ref") WHERE "external_ref" <> '';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "marketing_settings" (
  "organization_id" uuid PRIMARY KEY DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "whatsapp_campaigns_enabled" boolean NOT NULL DEFAULT false,
  "updated_by" uuid REFERENCES "users"("id"),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "message_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "message_templates" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "message_templates";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "message_templates" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "marketing_audiences" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_audiences" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "marketing_audiences";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "marketing_audiences" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "campaign_sends" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "campaign_sends" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "campaign_sends";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "campaign_sends" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "campaign_recipients" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "campaign_recipients" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "campaign_recipients";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "campaign_recipients" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "marketing_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "marketing_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "marketing_settings";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "marketing_settings" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "message_templates", "marketing_audiences", "campaign_sends", "campaign_recipients", "marketing_settings" TO plu_app;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'marketing.templates', 'read'), ('owner', 'marketing.templates', 'write'), ('owner', 'marketing.templates', 'approve'),
  ('owner', 'marketing.audiences', 'read'), ('owner', 'marketing.audiences', 'write'),
  ('owner', 'marketing.sends', 'read'), ('owner', 'marketing.sends', 'write'), ('owner', 'marketing.settings', 'admin'),
  ('marketing', 'marketing.templates', 'read'), ('marketing', 'marketing.templates', 'write'),
  ('marketing', 'marketing.audiences', 'read'), ('marketing', 'marketing.audiences', 'write'),
  ('marketing', 'marketing.sends', 'read'), ('marketing', 'marketing.sends', 'write')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
