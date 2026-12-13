CREATE SEQUENCE "message_receipt_sequence" AS bigint;
--> statement-breakpoint
ALTER TABLE "messages" ADD COLUMN "receipt_sequence" bigint;
--> statement-breakpoint
ALTER TABLE "messages" ALTER COLUMN "receipt_sequence" SET DEFAULT nextval('message_receipt_sequence');
--> statement-breakpoint
ALTER SEQUENCE "message_receipt_sequence" OWNED BY "messages"."receipt_sequence";
--> statement-breakpoint
GRANT USAGE ON SEQUENCE "message_receipt_sequence" TO plu_app;
--> statement-breakpoint
CREATE UNIQUE INDEX "messages_id_org_conversation" ON "messages" ("id", "organization_id", "conversation_id");
--> statement-breakpoint
CREATE TABLE "whatsapp_order_requests" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "organization_id" uuid NOT NULL DEFAULT app_current_org() REFERENCES "organizations"("id"),
  "conversation_id" uuid NOT NULL,
  "source_message_id" uuid NOT NULL,
  "latest_message_id" uuid NOT NULL,
  "closed_through_message_id" uuid,
  "customer_id" uuid,
  "status" text NOT NULL DEFAULT 'requested',
  "department" text,
  "customer_kind" text NOT NULL DEFAULT 'unknown',
  "requested_product" text,
  "quantity" text,
  "delivery_date" text,
  "city" text,
  "budget" text,
  "budget_currency" text,
  "summary" text,
  "requirements" text,
  "adapter_key" text NOT NULL,
  "reviewed_department" text,
  "reviewed_customer_kind" text,
  "reviewed_product_reference" text,
  "reviewed_by" uuid REFERENCES "users"("id"),
  "closed_at" timestamptz,
  "record_version" integer NOT NULL DEFAULT 1,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "whatsapp_requests_department_ck" CHECK ("department" IN ('Flowers', 'Events', 'Other') AND "reviewed_department" IN ('Flowers', 'Events', 'Other')),
  CONSTRAINT "whatsapp_requests_kind_ck" CHECK ("customer_kind" IN ('business', 'individual', 'unknown') AND "reviewed_customer_kind" IN ('business', 'individual', 'unknown')),
  CONSTRAINT "whatsapp_requests_lifecycle_ck" CHECK (
    ("status" = 'requested' AND "closed_at" IS NULL AND "closed_through_message_id" IS NULL AND "reviewed_by" IS NULL
      AND "reviewed_department" IS NULL AND "reviewed_customer_kind" IS NULL AND "reviewed_product_reference" IS NULL)
    OR ("status" IN ('reviewed', 'closed') AND "closed_at" IS NOT NULL AND "closed_through_message_id" IS NOT NULL AND "reviewed_by" IS NOT NULL
      AND (("status" = 'reviewed' AND "reviewed_department" IS NOT NULL AND "reviewed_customer_kind" IS NOT NULL
        AND "reviewed_product_reference" IS NOT NULL AND btrim("reviewed_product_reference") <> '')
        OR ("status" = 'closed' AND "reviewed_department" IS NULL AND "reviewed_customer_kind" IS NULL AND "reviewed_product_reference" IS NULL)))
  ),
  CONSTRAINT "whatsapp_requests_conversation_fk" FOREIGN KEY ("conversation_id", "organization_id") REFERENCES "conversations"("id", "organization_id"),
  CONSTRAINT "whatsapp_requests_customer_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers"("id", "organization_id"),
  CONSTRAINT "whatsapp_requests_source_fk" FOREIGN KEY ("source_message_id", "organization_id", "conversation_id") REFERENCES "messages"("id", "organization_id", "conversation_id"),
  CONSTRAINT "whatsapp_requests_latest_fk" FOREIGN KEY ("latest_message_id", "organization_id", "conversation_id") REFERENCES "messages"("id", "organization_id", "conversation_id"),
  CONSTRAINT "whatsapp_requests_fence_fk" FOREIGN KEY ("closed_through_message_id", "organization_id", "conversation_id") REFERENCES "messages"("id", "organization_id", "conversation_id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_requests_open_conversation" ON "whatsapp_order_requests" ("organization_id", "conversation_id") WHERE "status" = 'requested';
--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_requests_source_message" ON "whatsapp_order_requests" ("organization_id", "source_message_id");
--> statement-breakpoint
CREATE INDEX "whatsapp_requests_org_updated" ON "whatsapp_order_requests" ("organization_id", "updated_at", "id");
--> statement-breakpoint
CREATE INDEX "whatsapp_requests_conversation_closed" ON "whatsapp_order_requests" ("organization_id", "conversation_id", "closed_at");
--> statement-breakpoint
ALTER TABLE "whatsapp_order_requests" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "whatsapp_order_requests" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "whatsapp_order_requests" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE ON "whatsapp_order_requests" TO plu_app;
