ALTER TABLE "datasets" ADD COLUMN "name_ar" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "fields" ADD COLUMN "label_ar" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "fields" ADD COLUMN "read_only" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "fields" ADD COLUMN "protected" boolean DEFAULT false NOT NULL;
--> statement-breakpoint
ALTER TABLE "fields" ADD COLUMN "default_text" text;
--> statement-breakpoint
ALTER TABLE "fields" ADD COLUMN "validation" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "fields" ADD COLUMN "options" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "fields" ADD COLUMN "reference_dataset_key" text;
--> statement-breakpoint
ALTER TABLE "fields" ADD COLUMN "archived_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "external_customer_id" text;
--> statement-breakpoint
ALTER TABLE "sales_invoices" ADD COLUMN "imported_provisional_net" numeric(18, 4);
--> statement-breakpoint
COMMENT ON COLUMN "sales_invoices"."ososs_customer_id" IS 'Spreadsheet column retained for the import profile. Product name: external customer reference. Do not drop.';
--> statement-breakpoint
COMMENT ON COLUMN "sales_invoices"."ososs_provisional_net_profit" IS 'Spreadsheet column retained for the import profile. Product name: imported provisional net. Do not drop.';
--> statement-breakpoint
COMMENT ON COLUMN "sales_invoices"."external_customer_id" IS 'Neutral copy of ososs_customer_id. Maintained by sales_invoices_sync_external.';
--> statement-breakpoint
COMMENT ON COLUMN "sales_invoices"."imported_provisional_net" IS 'Neutral copy of ososs_provisional_net_profit. Maintained by sales_invoices_sync_external.';
--> statement-breakpoint
CREATE TABLE "field_permissions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "field_id" uuid NOT NULL,
  "role_code" text NOT NULL,
  "can_read" boolean DEFAULT false NOT NULL,
  "can_write" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "field_revisions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "field_id" uuid NOT NULL,
  "actor_id" uuid,
  "action" text NOT NULL,
  "before" jsonb,
  "after" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "field_values" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "field_id" uuid NOT NULL,
  "record_id" uuid NOT NULL,
  "value_text" text,
  "value_long_text" text,
  "value_integer" integer,
  "value_decimal" numeric(18, 4),
  "value_boolean" boolean,
  "value_date" date,
  "value_timestamp" timestamp with time zone,
  "value_options" jsonb
);
--> statement-breakpoint
ALTER TABLE "field_permissions" ADD CONSTRAINT "field_permissions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "field_permissions" ADD CONSTRAINT "field_permissions_field_id_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."fields"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "field_revisions" ADD CONSTRAINT "field_revisions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "field_revisions" ADD CONSTRAINT "field_revisions_field_id_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."fields"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "field_revisions" ADD CONSTRAINT "field_revisions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "field_values" ADD CONSTRAINT "field_values_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "field_values" ADD CONSTRAINT "field_values_field_id_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."fields"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "field_permissions_field_role" ON "field_permissions" USING btree ("field_id","role_code");
--> statement-breakpoint
CREATE UNIQUE INDEX "field_values_field_record" ON "field_values" USING btree ("field_id","record_id");
--> statement-breakpoint
ALTER TABLE "field_permissions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "field_permissions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "field_permissions" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "field_revisions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "field_revisions" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "field_revisions" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "field_values" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "field_values" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "field_values" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
CREATE OR REPLACE FUNCTION sales_invoices_sync_external() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.external_customer_id := NEW.ososs_customer_id;
  NEW.imported_provisional_net := NEW.ososs_provisional_net_profit;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS sales_invoices_sync_external ON "sales_invoices";
--> statement-breakpoint
CREATE TRIGGER sales_invoices_sync_external
  BEFORE INSERT OR UPDATE ON "sales_invoices"
  FOR EACH ROW EXECUTE FUNCTION sales_invoices_sync_external();
--> statement-breakpoint
UPDATE "sales_invoices"
SET "ososs_customer_id" = "ososs_customer_id"
WHERE "ososs_customer_id" IS NOT NULL OR "ososs_provisional_net_profit" IS NOT NULL OR "external_customer_id" IS NULL;
--> statement-breakpoint
UPDATE "fields"
SET "label" = 'External customer ID',
    "description" = 'Imported customer reference. The spreadsheet header stays in the import profile.'
WHERE "key" = 'ososs_customer_id';
--> statement-breakpoint
UPDATE "fields"
SET "label" = 'Imported provisional net',
    "description" = 'Imported figure from the source file. It is not calculated gross profit.'
WHERE "key" = 'ososs_provisional_net_profit';
--> statement-breakpoint
UPDATE "datasets" SET "name" = 'Sales invoices' WHERE "key" = 'sales_invoice' AND "name" ILIKE '%ossos%';
--> statement-breakpoint
UPDATE "page_configs" SET "title" = 'Sales invoices' WHERE "title" ILIKE '%ossos%';
--> statement-breakpoint
UPDATE "fields"
SET "protected" = true, "read_only" = true
WHERE "key" IN ('invoice_number', 'department');
--> statement-breakpoint
UPDATE "fields"
SET "read_only" = true
WHERE "source_kind" IN ('imported', 'calculated', 'context');
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "field_permissions", "field_revisions", "field_values" TO plu_app;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION sales_invoices_sync_external() TO plu_app;
