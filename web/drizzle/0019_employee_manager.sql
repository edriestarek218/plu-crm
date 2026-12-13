ALTER TABLE "employees" ADD COLUMN IF NOT EXISTS "manager_employee_id" uuid REFERENCES "employees"("id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "employees_manager" ON "employees" ("organization_id", "manager_employee_id");
