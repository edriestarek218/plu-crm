CREATE UNIQUE INDEX IF NOT EXISTS "tasks_id_org" ON "tasks" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "parent_task_id" uuid;
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "started_at" timestamptz;
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_parent_org_fk";
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_parent_org_fk" FOREIGN KEY ("parent_task_id", "organization_id") REFERENCES "tasks"("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_relationship";
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_status_check";
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_status_check" CHECK ("status" IN ('open', 'in_progress', 'done', 'cancelled')) NOT VALID;
--> statement-breakpoint
ALTER TABLE "tasks" DROP CONSTRAINT IF EXISTS "tasks_not_own_parent";
--> statement-breakpoint
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_not_own_parent" CHECK ("parent_task_id" IS NULL OR "parent_task_id" <> "id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tasks_parent" ON "tasks" ("organization_id", "parent_task_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "task_checklist_items" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "task_id" uuid NOT NULL,
  "body" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "done_at" timestamptz,
  "done_by" uuid REFERENCES "users"("id"),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "task_checklist_items_task_org_fk" FOREIGN KEY ("task_id", "organization_id") REFERENCES "tasks"("id", "organization_id")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "task_checklist_items_task" ON "task_checklist_items" ("organization_id", "task_id", "sort_order");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "notification_rules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "event" text NOT NULL CHECK ("event" IN ('lead.assigned', 'task.assigned', 'lead.stage_changed', 'request.submitted', 'request.decided')),
  "recipient" text NOT NULL CHECK ("recipient" IN ('assignee', 'department_managers', 'reviewer', 'requester') OR "recipient" LIKE 'role:%'),
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "notification_rules_unique" ON "notification_rules" ("organization_id", "event", "recipient");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lead_routing_rules" (
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "department_id" uuid NOT NULL,
  "mode" text NOT NULL DEFAULT 'manual' CHECK ("mode" IN ('manual', 'round_robin', 'least_open')),
  "last_employee_id" uuid,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("organization_id", "department_id"),
  CONSTRAINT "lead_routing_rules_department_org_fk" FOREIGN KEY ("department_id", "organization_id") REFERENCES "departments"("id", "organization_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stage_automations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "stage_id" uuid NOT NULL,
  "create_task_title" text NOT NULL DEFAULT '',
  "create_task_due_days" integer CHECK ("create_task_due_days" IS NULL OR "create_task_due_days" BETWEEN 0 AND 365),
  "notify" boolean NOT NULL DEFAULT false,
  "required_fields" text[] NOT NULL DEFAULT '{}',
  "active" boolean NOT NULL DEFAULT true,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "stage_automations_stage_org_fk" FOREIGN KEY ("stage_id", "organization_id") REFERENCES "pipeline_stages"("id", "organization_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "stage_automations_stage" ON "stage_automations" ("organization_id", "stage_id");
--> statement-breakpoint
ALTER TABLE "tasks" ADD COLUMN IF NOT EXISTS "automation_id" uuid;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "internal_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "type" text NOT NULL CHECK ("type" IN ('general', 'leave', 'absence')),
  "title" text NOT NULL,
  "body" text NOT NULL DEFAULT '',
  "requester_user_id" uuid NOT NULL REFERENCES "users"("id"),
  "reviewer_employee_id" uuid NOT NULL,
  "status" text NOT NULL DEFAULT 'submitted' CHECK ("status" IN ('submitted', 'approved', 'rejected', 'withdrawn')),
  "starts_on" date,
  "ends_on" date,
  "decision_note" text NOT NULL DEFAULT '',
  "decided_at" timestamptz,
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "internal_requests_reviewer_org_fk" FOREIGN KEY ("reviewer_employee_id", "organization_id") REFERENCES "employees"("id", "organization_id"),
  CHECK ("ends_on" IS NULL OR "starts_on" IS NULL OR "ends_on" >= "starts_on"),
  CHECK ("type" = 'general' OR ("starts_on" IS NOT NULL AND "ends_on" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "internal_requests_reviewer" ON "internal_requests" ("organization_id", "reviewer_employee_id", "status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "internal_requests_requester" ON "internal_requests" ("organization_id", "requester_user_id", "created_at");
--> statement-breakpoint
ALTER TABLE "task_checklist_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "task_checklist_items" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "task_checklist_items";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "task_checklist_items" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "notification_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "notification_rules" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "notification_rules";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "notification_rules" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "lead_routing_rules" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "lead_routing_rules" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "lead_routing_rules";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "lead_routing_rules" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "stage_automations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "stage_automations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "stage_automations";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "stage_automations" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
ALTER TABLE "internal_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "internal_requests" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "internal_requests";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "internal_requests" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "task_checklist_items", "notification_rules", "lead_routing_rules", "stage_automations", "internal_requests" TO plu_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION seed_notification_rules() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO "notification_rules" ("organization_id", "event", "recipient")
  VALUES (NEW."id", 'lead.assigned', 'assignee'), (NEW."id", 'task.assigned', 'assignee'), (NEW."id", 'lead.stage_changed', 'assignee'), (NEW."id", 'request.submitted', 'reviewer'), (NEW."id", 'request.decided', 'requester')
  ON CONFLICT ("organization_id", "event", "recipient") DO NOTHING;
  RETURN NEW;
END $$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS organizations_seed_notification_rules ON "organizations";
--> statement-breakpoint
CREATE TRIGGER organizations_seed_notification_rules AFTER INSERT ON "organizations" FOR EACH ROW EXECUTE FUNCTION seed_notification_rules();
--> statement-breakpoint
INSERT INTO "notification_rules" ("organization_id", "event", "recipient")
SELECT o."id", r.event, r.recipient FROM "organizations" o
CROSS JOIN (VALUES ('lead.assigned', 'assignee'), ('task.assigned', 'assignee'), ('lead.stage_changed', 'assignee'), ('request.submitted', 'reviewer'), ('request.decided', 'requester')) AS r(event, recipient)
ON CONFLICT ("organization_id", "event", "recipient") DO NOTHING;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN (VALUES
  ('owner', 'requests', 'read'), ('owner', 'requests', 'write'), ('owner', 'requests', 'review'), ('owner', 'crm.automation', 'admin'),
  ('finance', 'requests', 'read'), ('finance', 'requests', 'write'), ('finance', 'crm.notifications', 'read'),
  ('sales', 'requests', 'read'), ('sales', 'requests', 'write'),
  ('marketing', 'requests', 'read'), ('marketing', 'requests', 'write'), ('marketing', 'crm.notifications', 'read'),
  ('manager', 'requests', 'read'), ('manager', 'requests', 'write'), ('manager', 'requests', 'review'),
  ('customer_support', 'requests', 'read'), ('customer_support', 'requests', 'write'),
  ('employee', 'requests', 'read'), ('employee', 'requests', 'write'),
  ('sales_manager', 'requests', 'read'), ('sales_manager', 'requests', 'write'), ('sales_manager', 'requests', 'review'), ('sales_manager', 'crm.automation', 'admin'),
  ('operations_manager', 'requests', 'read'), ('operations_manager', 'requests', 'write'), ('operations_manager', 'requests', 'review'),
  ('operations_member', 'requests', 'read'), ('operations_member', 'requests', 'write')
) AS g(role_code, resource, action) ON true
JOIN "roles" r ON r."organization_id" IS NULL AND r."code" = g.role_code
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
