ALTER TABLE "ai_dispatch_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_dispatch_jobs" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
DROP POLICY IF EXISTS tenant_isolation ON "ai_dispatch_jobs";--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ai_dispatch_jobs" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
