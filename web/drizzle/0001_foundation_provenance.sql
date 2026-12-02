ALTER TABLE "calculation_snapshots" ADD COLUMN "input_snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "current_calculations" ADD COLUMN "input_snapshot" jsonb;--> statement-breakpoint
CREATE INDEX "sales_invoices_department_invoice" ON "sales_invoices" USING btree ("department","invoice_number");