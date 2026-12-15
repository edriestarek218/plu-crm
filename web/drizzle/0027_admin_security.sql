-- Phase 5: admin and security (B104, O77, B90, B105, B106, O81).
ALTER TABLE "auth_sessions" ADD COLUMN IF NOT EXISTS "ip" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "auth_sessions" ADD COLUMN IF NOT EXISTS "user_agent" text NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_events_auth" ON "audit_events" ("organization_id", "created_at" DESC) WHERE "action" LIKE 'auth.%';
--> statement-breakpoint
ALTER TABLE "brand_settings" ADD COLUMN IF NOT EXISTS "primary_color" text;
--> statement-breakpoint
ALTER TABLE "brand_settings" ADD COLUMN IF NOT EXISTS "accent_color" text;
--> statement-breakpoint
ALTER TABLE "brand_settings" ADD COLUMN IF NOT EXISTS "logo_file" uuid;
--> statement-breakpoint
ALTER TABLE "brand_settings" ADD COLUMN IF NOT EXISTS "logo_content_type" text;
--> statement-breakpoint
ALTER TABLE "brand_settings" DROP CONSTRAINT IF EXISTS "brand_settings_colors";
--> statement-breakpoint
ALTER TABLE "brand_settings" ADD CONSTRAINT "brand_settings_colors" CHECK (("primary_color" IS NULL OR "primary_color" ~ '^#[0-9a-f]{6}$') AND ("accent_color" IS NULL OR "accent_color" ~ '^#[0-9a-f]{6}$'));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "file_folders" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "name" text NOT NULL,
  "created_by" uuid REFERENCES "users"("id"),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "file_folders_id_org" UNIQUE ("id", "organization_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "file_folders_name" ON "file_folders" ("organization_id", lower("name"));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "file_folder_grants" (
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "folder_id" uuid NOT NULL,
  "role_id" uuid NOT NULL REFERENCES "roles"("id"),
  "access" text NOT NULL CHECK ("access" IN ('read', 'write')),
  PRIMARY KEY ("folder_id", "role_id"),
  CONSTRAINT "file_folder_grants_folder_fk" FOREIGN KEY ("folder_id", "organization_id") REFERENCES "file_folders"("id", "organization_id") ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stored_files" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "folder_id" uuid NOT NULL,
  "original_name" text NOT NULL,
  "storage_key" uuid NOT NULL UNIQUE,
  "content_type" text NOT NULL,
  "size_bytes" bigint NOT NULL,
  "sha256" text NOT NULL,
  "customer_id" uuid REFERENCES "customers"("id"),
  "lead_id" uuid REFERENCES "leads"("id"),
  "uploaded_by" uuid NOT NULL REFERENCES "users"("id"),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "deleted_at" timestamptz,
  "deleted_by" uuid REFERENCES "users"("id"),
  CONSTRAINT "stored_files_folder_fk" FOREIGN KEY ("folder_id", "organization_id") REFERENCES "file_folders"("id", "organization_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stored_files_folder" ON "stored_files" ("organization_id", "folder_id") WHERE "deleted_at" IS NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stored_files_customer" ON "stored_files" ("organization_id", "customer_id") WHERE "customer_id" IS NOT NULL;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "stored_files_lead" ON "stored_files" ("organization_id", "lead_id") WHERE "lead_id" IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integration_tokens" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "name" text NOT NULL,
  "token_hash" text NOT NULL UNIQUE,
  "token_prefix" text NOT NULL,
  "scopes" text[] NOT NULL DEFAULT '{}',
  "created_by" uuid NOT NULL REFERENCES "users"("id"),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "last_used_at" timestamptz,
  "revoked_at" timestamptz,
  "revoked_by" uuid REFERENCES "users"("id")
);
--> statement-breakpoint
ALTER TABLE "file_folders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "file_folders" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "file_folders";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "file_folders" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "file_folder_grants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "file_folder_grants" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "file_folder_grants";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "file_folder_grants" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "stored_files" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stored_files" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "stored_files";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "stored_files" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "integration_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "integration_tokens" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "integration_tokens";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "integration_tokens" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "file_folders", "file_folder_grants", "stored_files", "integration_tokens" TO plu_app;
--> statement-breakpoint
-- A bearer token arrives before any organization is known, so the lookup by hash bypasses RLS here and nowhere else.
CREATE OR REPLACE FUNCTION app_integration_token(p_hash text)
RETURNS TABLE (id uuid, organization_id uuid, created_by uuid, name text, scopes text[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE integration_tokens t SET last_used_at = now()
  WHERE t.token_hash = p_hash AND t.revoked_at IS NULL AND (t.last_used_at IS NULL OR t.last_used_at < now() - interval '1 minute');
  RETURN QUERY SELECT t.id, t.organization_id, t.created_by, t.name, t.scopes FROM integration_tokens t
  WHERE t.token_hash = p_hash AND t.revoked_at IS NULL;
END $$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_integration_token(text) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_integration_token(text) TO plu_app;
--> statement-breakpoint
ALTER TABLE "integration_outbox" ADD COLUMN IF NOT EXISTS "delivery_status" text NOT NULL DEFAULT 'pending';
--> statement-breakpoint
ALTER TABLE "integration_outbox" ADD COLUMN IF NOT EXISTS "attempts" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "integration_outbox" ADD COLUMN IF NOT EXISTS "next_attempt_at" timestamptz NOT NULL DEFAULT now();
--> statement-breakpoint
ALTER TABLE "integration_outbox" ADD COLUMN IF NOT EXISTS "last_error" text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE "integration_outbox" ADD COLUMN IF NOT EXISTS "delivered_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "integration_outbox" DROP CONSTRAINT IF EXISTS "integration_outbox_delivery_status";
--> statement-breakpoint
ALTER TABLE "integration_outbox" ADD CONSTRAINT "integration_outbox_delivery_status" CHECK ("delivery_status" IN ('pending', 'delivered', 'failed'));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "integration_outbox_due" ON "integration_outbox" ("organization_id", "next_attempt_at") WHERE "delivery_status" = 'pending';
--> statement-breakpoint
-- Platform table: a backup covers every tenant, so it has no organization_id and no tenant RLS. Access is by the organization.backups grants.
CREATE TABLE IF NOT EXISTS "backup_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "trigger" text NOT NULL CHECK ("trigger" IN ('schedule', 'manual')),
  "triggered_by" uuid REFERENCES "users"("id"),
  "status" text NOT NULL CHECK ("status" IN ('queued', 'running', 'succeeded', 'failed')),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "started_at" timestamptz,
  "finished_at" timestamptz,
  "file_name" text NOT NULL DEFAULT '',
  "size_bytes" bigint,
  "error" text NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "backup_runs_one_active" ON "backup_runs" ((true)) WHERE "status" IN ('queued', 'running');
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "backup_runs" TO plu_app;
--> statement-breakpoint
-- B106: global roles (organization_id IS NULL) stay readable everywhere; tenant roles only in their organization. plu_app cannot change global roles.
ALTER TABLE "roles" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "roles" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
DROP POLICY IF EXISTS roles_global_read ON "roles";
--> statement-breakpoint
CREATE POLICY roles_global_read ON "roles" FOR SELECT USING (organization_id IS NULL);
--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "roles";
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "roles" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
-- Sign-in runs before an organization is chosen, so role codes (including tenant custom roles) load through this function.
CREATE OR REPLACE FUNCTION app_user_roles(p_user uuid)
RETURNS SETOF text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = p_user
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app_user_roles(uuid) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_user_roles(uuid) TO plu_app;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'organization.security', 'read'), ('owner', 'organization.security', 'write'),
  ('owner', 'organization.backups', 'read'), ('owner', 'organization.backups', 'run'),
  ('owner', 'integration.tokens', 'admin'), ('owner', 'files', 'read'), ('owner', 'files', 'admin'),
  ('finance', 'files', 'read'), ('sales', 'files', 'read'), ('marketing', 'files', 'read'), ('manager', 'files', 'read'),
  ('customer_support', 'files', 'read'), ('employee', 'files', 'read'), ('sales_manager', 'files', 'read'),
  ('operations_manager', 'files', 'read'), ('operations_member', 'files', 'read')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
