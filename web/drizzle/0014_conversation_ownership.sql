ALTER TABLE "conversations" ADD COLUMN IF NOT EXISTS "handling_mode" text DEFAULT 'unassigned' NOT NULL;-->statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "actor_kind" text DEFAULT 'human' NOT NULL;-->statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "actor_employee_id" uuid;-->statement-breakpoint
ALTER TABLE "messages" ADD COLUMN IF NOT EXISTS "ownership_version_at_send" integer;-->statement-breakpoint
CREATE TABLE IF NOT EXISTS "ai_dispatch_jobs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "conversation_id" uuid NOT NULL,
  "expected_ownership_version" integer NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "suggestion_body" text DEFAULT '' NOT NULL,
  "adapter_key" text DEFAULT 'fake' NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "invalidated_at" timestamp with time zone,
  "dispatched_at" timestamp with time zone
);-->statement-breakpoint
CREATE INDEX IF NOT EXISTS "ai_dispatch_jobs_conversation_idx" ON "ai_dispatch_jobs" ("conversation_id");-->statement-breakpoint
CREATE INDEX IF NOT EXISTS "conversations_handling_mode_idx" ON "conversations" ("organization_id", "handling_mode");
