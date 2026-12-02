ALTER TABLE "organizations" ADD COLUMN "active_user_limit" integer DEFAULT 15 NOT NULL;
--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "record_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "contacts" ADD COLUMN "record_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "record_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN "record_version" integer DEFAULT 1 NOT NULL;
--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "label" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "organization_id" uuid;
--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "organizations" ("id");
--> statement-breakpoint
CREATE TABLE "teams" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "name" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "teams_org_name" ON "teams" ("organization_id", "name");
--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "team_id" uuid;
--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_team_id_fk" FOREIGN KEY ("team_id") REFERENCES "teams" ("id");
--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "actor_id" uuid NOT NULL,
  "operation" text NOT NULL,
  "idempotency_key" text NOT NULL,
  "request_hash" text NOT NULL,
  "record_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "idempotency_scope" ON "idempotency_keys" ("organization_id", "actor_id", "operation", "idempotency_key");
--> statement-breakpoint
CREATE TABLE "change_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "entity_type" text NOT NULL,
  "record_id" uuid NOT NULL,
  "change_type" text NOT NULL,
  "record_version" integer DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "change_events_org_time" ON "change_events" ("organization_id", "created_at");
--> statement-breakpoint
ALTER TABLE "teams" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "teams" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "teams" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "idempotency_keys" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "idempotency_keys" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "change_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "change_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "change_events" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "teams", "idempotency_keys", "change_events" TO plu_app;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN "roles" r ON r."code" = 'owner' AND r."organization_id" IS NULL
JOIN (VALUES ('organization.users', 'read'), ('organization.users', 'write')) AS g(resource, action) ON true
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
