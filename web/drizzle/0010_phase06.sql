ALTER TABLE "users" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_expires_at" timestamp with time zone;
--> statement-breakpoint
CREATE TABLE "auth_sessions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "user_id" uuid NOT NULL REFERENCES "users" ("id"),
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "auth_sessions_user" ON "auth_sessions" ("user_id", "revoked_at");
--> statement-breakpoint
CREATE TABLE "jobs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "actor_id" uuid NOT NULL,
  "job_type" text NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "progress" integer,
  "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "error" text DEFAULT '' NOT NULL,
  "idempotency_key" text DEFAULT '' NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "lease_until" timestamp with time zone,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "jobs_idempotency" ON "jobs" ("organization_id", "job_type", "idempotency_key") WHERE "idempotency_key" <> '';
--> statement-breakpoint
CREATE TABLE "dashboard_preferences" (
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "user_id" uuid NOT NULL,
  "hidden" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "range_key" text DEFAULT 'last_30_days' NOT NULL,
  "comparison_key" text DEFAULT 'previous' NOT NULL,
  PRIMARY KEY ("organization_id", "user_id")
);
--> statement-breakpoint
CREATE TABLE "rate_buckets" (
  "bucket" text PRIMARY KEY NOT NULL,
  "hits" integer DEFAULT 0 NOT NULL,
  "window_start" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "jobs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "jobs" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "jobs" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "dashboard_preferences" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "dashboard_preferences" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "dashboard_preferences" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "auth_sessions", "jobs", "dashboard_preferences", "rate_buckets" TO plu_app;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION notify_plu_change() RETURNS trigger AS $$
BEGIN
  PERFORM pg_notify('plu_changes', NEW.organization_id::text);
  RETURN NEW;
END $$ LANGUAGE plpgsql;
--> statement-breakpoint
DROP TRIGGER IF EXISTS change_events_notify ON "change_events";
--> statement-breakpoint
CREATE TRIGGER change_events_notify AFTER INSERT ON "change_events" FOR EACH ROW EXECUTE FUNCTION notify_plu_change();
