CREATE TABLE "channels" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "key" text NOT NULL,
  "name" text NOT NULL,
  "name_ar" text DEFAULT '' NOT NULL,
  "channel_type" text NOT NULL,
  "department_id" uuid,
  "enabled" boolean DEFAULT false NOT NULL,
  "connection_state" text DEFAULT 'disconnected' NOT NULL,
  "capabilities" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "channels_org_key" ON "channels" ("organization_id", "key");
--> statement-breakpoint
CREATE UNIQUE INDEX "channels_id_org" ON "channels" ("id", "organization_id");
--> statement-breakpoint
CREATE TABLE "conversation_statuses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "key" text NOT NULL,
  "name" text NOT NULL,
  "name_ar" text DEFAULT '' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "kind" text DEFAULT 'open' NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "conversation_statuses_org_key" ON "conversation_statuses" ("organization_id", "key");
--> statement-breakpoint
CREATE TABLE "communication_identities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "channel_id" uuid NOT NULL,
  "customer_id" uuid,
  "contact_id" uuid,
  "participant_key" text DEFAULT '' NOT NULL,
  "display_label" text DEFAULT '' NOT NULL,
  "match_status" text DEFAULT 'unresolved' NOT NULL,
  "source_note" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "communication_identities_id_org" ON "communication_identities" ("id", "organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "communication_identities_participant" ON "communication_identities" ("organization_id", "channel_id", "participant_key") WHERE "participant_key" <> '';
--> statement-breakpoint
CREATE TABLE "identity_link_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "identity_id" uuid NOT NULL,
  "from_customer_id" uuid,
  "to_customer_id" uuid,
  "actor_id" uuid,
  "reason" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversation_counters" (
  "organization_id" uuid PRIMARY KEY NOT NULL,
  "next_value" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "conversations" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "business_number" text NOT NULL,
  "channel_id" uuid NOT NULL,
  "customer_id" uuid,
  "contact_id" uuid,
  "identity_id" uuid,
  "department_id" uuid,
  "assigned_employee_id" uuid,
  "subject" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'new' NOT NULL,
  "priority" text DEFAULT 'normal' NOT NULL,
  "tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "last_message_at" timestamp with time zone,
  "last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone,
  "archived_at" timestamp with time zone,
  "assignment_version" integer DEFAULT 1 NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_org_business" ON "conversations" ("organization_id", "business_number");
--> statement-breakpoint
CREATE UNIQUE INDEX "conversations_id_org" ON "conversations" ("id", "organization_id");
--> statement-breakpoint
CREATE INDEX "conversations_org_activity" ON "conversations" ("organization_id", "last_activity_at");
--> statement-breakpoint
CREATE INDEX "conversations_org_assignee" ON "conversations" ("organization_id", "assigned_employee_id", "status");
--> statement-breakpoint
CREATE INDEX "conversations_org_customer" ON "conversations" ("organization_id", "customer_id");
--> statement-breakpoint
CREATE TABLE "conversation_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "conversation_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "from_value" text DEFAULT '' NOT NULL,
  "to_value" text DEFAULT '' NOT NULL,
  "from_employee_id" uuid,
  "to_employee_id" uuid,
  "actor_id" uuid,
  "reason" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "conversation_events_conversation" ON "conversation_events" ("conversation_id", "created_at");
--> statement-breakpoint
CREATE TABLE "conversation_reads" (
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "conversation_id" uuid NOT NULL,
  "user_id" uuid NOT NULL,
  "last_read_at" timestamp with time zone,
  PRIMARY KEY ("conversation_id", "user_id")
);
--> statement-breakpoint
CREATE TABLE "messages" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "conversation_id" uuid NOT NULL,
  "direction" text NOT NULL,
  "recording_state" text DEFAULT 'recorded' NOT NULL,
  "external_delivery" text DEFAULT '' NOT NULL,
  "external_ref" text DEFAULT '' NOT NULL,
  "message_type" text DEFAULT 'text' NOT NULL,
  "body" text DEFAULT '' NOT NULL,
  "reply_to_id" uuid,
  "sender_label" text DEFAULT '' NOT NULL,
  "provenance" text DEFAULT '' NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "messages_id_org" ON "messages" ("id", "organization_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "messages_external_ref" ON "messages" ("organization_id", "external_ref") WHERE "external_ref" <> '';
--> statement-breakpoint
CREATE INDEX "messages_conversation_time" ON "messages" ("organization_id", "conversation_id", "created_at");
--> statement-breakpoint
CREATE TABLE "message_attachments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "message_id" uuid NOT NULL,
  "file_name" text DEFAULT '' NOT NULL,
  "content_type" text DEFAULT '' NOT NULL,
  "byte_size" integer DEFAULT 0 NOT NULL,
  "storage_state" text DEFAULT 'metadata_only' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ticket_counters" (
  "organization_id" uuid PRIMARY KEY NOT NULL,
  "next_value" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ticket_categories" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "key" text NOT NULL,
  "name" text NOT NULL,
  "name_ar" text DEFAULT '' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_categories_org_key" ON "ticket_categories" ("organization_id", "key");
--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_categories_id_org" ON "ticket_categories" ("id", "organization_id");
--> statement-breakpoint
CREATE TABLE "ticket_statuses" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "key" text NOT NULL,
  "name" text NOT NULL,
  "name_ar" text DEFAULT '' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "kind" text DEFAULT 'open' NOT NULL,
  "requires_summary" boolean DEFAULT false NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_statuses_org_key" ON "ticket_statuses" ("organization_id", "key");
--> statement-breakpoint
CREATE TABLE "ticket_priorities" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "key" text NOT NULL,
  "name" text NOT NULL,
  "name_ar" text DEFAULT '' NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "ticket_priorities_org_key" ON "ticket_priorities" ("organization_id", "key");
--> statement-breakpoint
CREATE TABLE "tickets" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "ticket_number" text NOT NULL,
  "customer_id" uuid,
  "contact_id" uuid,
  "conversation_id" uuid,
  "lead_id" uuid,
  "category_id" uuid,
  "subject" text NOT NULL,
  "description" text DEFAULT '' NOT NULL,
  "source" text DEFAULT 'manual' NOT NULL,
  "department_id" uuid,
  "assigned_employee_id" uuid,
  "priority" text DEFAULT 'normal' NOT NULL,
  "status" text DEFAULT 'new' NOT NULL,
  "due_on" date,
  "resolved_at" timestamp with time zone,
  "closed_at" timestamp with time zone,
  "resolution_summary" text DEFAULT '' NOT NULL,
  "reopen_reason" text DEFAULT '' NOT NULL,
  "archived_at" timestamp with time zone,
  "assignment_version" integer DEFAULT 1 NOT NULL,
  "created_by" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_org_number" ON "tickets" ("organization_id", "ticket_number");
--> statement-breakpoint
CREATE UNIQUE INDEX "tickets_id_org" ON "tickets" ("id", "organization_id");
--> statement-breakpoint
CREATE INDEX "tickets_org_status" ON "tickets" ("organization_id", "status", "priority");
--> statement-breakpoint
CREATE INDEX "tickets_org_assignee" ON "tickets" ("organization_id", "assigned_employee_id", "due_on");
--> statement-breakpoint
CREATE INDEX "tickets_org_customer" ON "tickets" ("organization_id", "customer_id");
--> statement-breakpoint
CREATE TABLE "ticket_conversation_links" (
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "ticket_id" uuid NOT NULL,
  "conversation_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  PRIMARY KEY ("ticket_id", "conversation_id")
);
--> statement-breakpoint
CREATE TABLE "ticket_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "ticket_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "from_value" text DEFAULT '' NOT NULL,
  "to_value" text DEFAULT '' NOT NULL,
  "from_employee_id" uuid,
  "to_employee_id" uuid,
  "actor_id" uuid,
  "reason" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ticket_events_ticket" ON "ticket_events" ("ticket_id", "created_at");
--> statement-breakpoint
CREATE TABLE "internal_notes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "customer_id" uuid,
  "lead_id" uuid,
  "conversation_id" uuid,
  "ticket_id" uuid,
  "body" text NOT NULL,
  "actor_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "internal_notes_parent" CHECK (customer_id IS NOT NULL OR lead_id IS NOT NULL OR conversation_id IS NOT NULL OR ticket_id IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX "internal_notes_customer" ON "internal_notes" ("organization_id", "customer_id", "created_at");
--> statement-breakpoint
CREATE INDEX "internal_notes_ticket" ON "internal_notes" ("organization_id", "ticket_id");
--> statement-breakpoint
CREATE TABLE "notifications" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid DEFAULT app_current_org() NOT NULL,
  "user_id" uuid NOT NULL,
  "kind" text NOT NULL,
  "record_type" text NOT NULL,
  "record_id" uuid NOT NULL,
  "body" text DEFAULT '' NOT NULL,
  "dedupe_key" text NOT NULL,
  "read_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_dedupe" ON "notifications" ("organization_id", "user_id", "dedupe_key");
--> statement-breakpoint
CREATE INDEX "notifications_user" ON "notifications" ("organization_id", "user_id", "read_at");
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "conversations" ADD CONSTRAINT "conversations_channel_org_fk" FOREIGN KEY ("channel_id", "organization_id") REFERENCES "channels" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "messages" ADD CONSTRAINT "messages_conversation_org_fk" FOREIGN KEY ("conversation_id", "organization_id") REFERENCES "conversations" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "communication_identities" ADD CONSTRAINT "identities_channel_org_fk" FOREIGN KEY ("channel_id", "organization_id") REFERENCES "channels" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "communication_identities" ADD CONSTRAINT "identities_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_customer_org_fk" FOREIGN KEY ("customer_id", "organization_id") REFERENCES "customers" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_lead_org_fk" FOREIGN KEY ("lead_id", "organization_id") REFERENCES "leads" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_conversation_org_fk" FOREIGN KEY ("conversation_id", "organization_id") REFERENCES "conversations" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "tickets" ADD CONSTRAINT "tickets_category_org_fk" FOREIGN KEY ("category_id", "organization_id") REFERENCES "ticket_categories" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "ticket_conversation_links" ADD CONSTRAINT "ticket_links_ticket_org_fk" FOREIGN KEY ("ticket_id", "organization_id") REFERENCES "tickets" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "ticket_conversation_links" ADD CONSTRAINT "ticket_links_conversation_org_fk" FOREIGN KEY ("conversation_id", "organization_id") REFERENCES "conversations" ("id", "organization_id");
--> statement-breakpoint
ALTER TABLE "channels" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "channels" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "channels" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "conversation_statuses" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "conversation_statuses" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "conversation_statuses" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "communication_identities" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "communication_identities" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "communication_identities" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "identity_link_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "identity_link_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "identity_link_events" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "conversation_counters" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "conversation_counters" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "conversation_counters" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "conversations" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "conversations" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "conversations" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "conversation_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "conversation_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "conversation_events" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "conversation_reads" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "conversation_reads" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "conversation_reads" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "messages" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "messages" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "messages" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "message_attachments" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "message_attachments" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "message_attachments" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "ticket_counters" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ticket_counters" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ticket_counters" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "ticket_categories" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ticket_categories" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ticket_categories" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "ticket_statuses" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ticket_statuses" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ticket_statuses" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "ticket_priorities" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ticket_priorities" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ticket_priorities" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "tickets" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "tickets" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "tickets" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "ticket_conversation_links" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ticket_conversation_links" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ticket_conversation_links" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "ticket_events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ticket_events" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "ticket_events" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "internal_notes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "internal_notes" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "internal_notes" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "notifications" FORCE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY tenant_isolation ON "notifications" USING (organization_id = app_current_org()) WITH CHECK (organization_id = app_current_org());
--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "channels", "conversation_statuses", "communication_identities", "identity_link_events", "conversation_counters", "conversations", "conversation_events", "conversation_reads", "messages", "message_attachments", "ticket_counters", "ticket_categories", "ticket_statuses", "ticket_priorities", "tickets", "ticket_conversation_links", "ticket_events", "internal_notes", "notifications" TO plu_app;
--> statement-breakpoint
INSERT INTO "channels" ("organization_id", "key", "name", "name_ar", "channel_type", "enabled", "connection_state", "capabilities")
SELECT "id", 'local', 'Recorded communication', 'تواصل مسجل', 'local', true, 'local', '["record","draft","note"]'::jsonb FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "channels" ("organization_id", "key", "name", "channel_type", "enabled", "connection_state", "capabilities")
SELECT o."id", c.key, c.name, c.key, false, 'disconnected', '[]'::jsonb
FROM "organizations" o
JOIN (VALUES ('whatsapp', 'WhatsApp'), ('instagram', 'Instagram'), ('messenger', 'Messenger'), ('email', 'Email'), ('sms', 'SMS')) AS c(key, name) ON true
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "conversation_statuses" ("organization_id", "key", "name", "name_ar", "sort_order", "kind")
SELECT o."id", s.key, s.name, s.name_ar, s.sort_order, s.kind
FROM "organizations" o
JOIN (VALUES
  ('new', 'New', 'جديد', 10, 'open'),
  ('open', 'Open', 'مفتوح', 20, 'open'),
  ('pending', 'Pending', 'معلق', 30, 'pending'),
  ('resolved', 'Resolved', 'محلول', 40, 'resolved'),
  ('archived', 'Archived', 'مؤرشف', 50, 'archived')
) AS s(key, name, name_ar, sort_order, kind) ON true
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "ticket_categories" ("organization_id", "key", "name", "name_ar", "sort_order")
SELECT o."id", c.key, c.name, c.name_ar, c.sort_order
FROM "organizations" o
JOIN (VALUES
  ('general', 'General inquiry', 'استفسار عام', 10),
  ('order', 'Order inquiry', 'استفسار طلب', 20),
  ('amendment', 'Order amendment', 'تعديل طلب', 30),
  ('complaint', 'Complaint', 'شكوى', 40),
  ('delivery', 'Delivery issue', 'مشكلة توصيل', 50),
  ('payment', 'Payment inquiry', 'استفسار دفع', 60),
  ('request', 'Customer request', 'طلب العميل', 70),
  ('other', 'Other', 'أخرى', 80)
) AS c(key, name, name_ar, sort_order) ON true
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "ticket_statuses" ("organization_id", "key", "name", "name_ar", "sort_order", "kind", "requires_summary")
SELECT o."id", s.key, s.name, s.name_ar, s.sort_order, s.kind, s.requires_summary
FROM "organizations" o
JOIN (VALUES
  ('new', 'New', 'جديد', 10, 'open', false),
  ('open', 'Open', 'مفتوح', 20, 'open', false),
  ('progress', 'In progress', 'قيد المعالجة', 30, 'open', false),
  ('waiting_customer', 'Waiting for customer', 'بانتظار العميل', 40, 'waiting', false),
  ('waiting_internal', 'Waiting for internal action', 'بانتظار إجراء داخلي', 50, 'waiting', false),
  ('resolved', 'Resolved', 'تم الحل', 60, 'resolved', true),
  ('closed', 'Closed', 'مغلق', 70, 'closed', true),
  ('reopened', 'Reopened', 'أعيد فتحه', 80, 'open', false)
) AS s(key, name, name_ar, sort_order, kind, requires_summary) ON true
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "ticket_priorities" ("organization_id", "key", "name", "name_ar", "sort_order")
SELECT o."id", p.key, p.name, p.name_ar, p.sort_order
FROM "organizations" o
JOIN (VALUES ('low', 'Low', 'منخفض', 10), ('normal', 'Normal', 'عادي', 20), ('high', 'High', 'مرتفع', 30), ('urgent', 'Urgent', 'عاجل', 40)) AS p(key, name, name_ar, sort_order) ON true
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "permission_grants" ("organization_id", "role_id", "resource", "action")
SELECT o."id", r."id", g.resource, g.action
FROM "organizations" o
JOIN "roles" r ON true
JOIN (VALUES
  ('owner', 'crm.tasks', 'export'),
  ('owner', 'crm.followups', 'export'),
  ('owner', 'organization.settings', 'read'),
  ('owner', 'organization.settings', 'write'),
  ('owner', 'crm.channels', 'read'),
  ('owner', 'crm.channels', 'write'),
  ('owner', 'crm.conversations', 'read'),
  ('owner', 'crm.conversations', 'write'),
  ('owner', 'crm.conversations', 'assign'),
  ('owner', 'crm.conversations', 'resolve'),
  ('owner', 'crm.conversations', 'export'),
  ('owner', 'crm.conversations', 'tenant'),
  ('owner', 'crm.messages', 'read'),
  ('owner', 'crm.messages', 'write'),
  ('owner', 'crm.tickets', 'read'),
  ('owner', 'crm.tickets', 'write'),
  ('owner', 'crm.tickets', 'assign'),
  ('owner', 'crm.tickets', 'resolve'),
  ('owner', 'crm.tickets', 'export'),
  ('owner', 'crm.tickets', 'tenant'),
  ('owner', 'crm.notifications', 'read'),
  ('sales', 'crm.conversations', 'read'),
  ('sales', 'crm.conversations', 'write'),
  ('sales', 'crm.messages', 'read'),
  ('sales', 'crm.messages', 'write'),
  ('sales', 'crm.tickets', 'read'),
  ('sales', 'crm.tickets', 'write'),
  ('sales', 'crm.notifications', 'read'),
  ('manager', 'crm.channels', 'read'),
  ('manager', 'crm.conversations', 'read'),
  ('manager', 'crm.conversations', 'department'),
  ('manager', 'crm.tickets', 'read'),
  ('manager', 'crm.tickets', 'department'),
  ('manager', 'crm.notifications', 'read'),
  ('customer_support', 'crm.channels', 'read'),
  ('customer_support', 'crm.conversations', 'read'),
  ('customer_support', 'crm.conversations', 'write'),
  ('customer_support', 'crm.conversations', 'assign'),
  ('customer_support', 'crm.conversations', 'resolve'),
  ('customer_support', 'crm.conversations', 'tenant'),
  ('customer_support', 'crm.messages', 'read'),
  ('customer_support', 'crm.messages', 'write'),
  ('customer_support', 'crm.tickets', 'read'),
  ('customer_support', 'crm.tickets', 'write'),
  ('customer_support', 'crm.tickets', 'assign'),
  ('customer_support', 'crm.tickets', 'resolve'),
  ('customer_support', 'crm.tickets', 'tenant'),
  ('customer_support', 'crm.notifications', 'read'),
  ('employee', 'crm.conversations', 'read'),
  ('employee', 'crm.messages', 'read'),
  ('employee', 'crm.tickets', 'read'),
  ('employee', 'crm.notifications', 'read')
) AS g(role_code, resource, action) ON g.role_code = r."code"
ON CONFLICT ("organization_id", "role_id", "resource", "action") WHERE "organization_id" IS NOT NULL DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT "id", 'conversation', 'Conversations', 'المحادثات' FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT "id", 'message', 'Messages', 'الرسائل' FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "datasets" ("organization_id", "key", "name", "name_ar")
SELECT "id", 'ticket', 'Tickets', 'التذاكر' FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "fields" ("dataset_id", "key", "data_type", "source_kind", "label", "label_ar", "description", "sort_order", "required", "read_only", "protected", "options")
SELECT d."id", f.key, f.data_type, 'context', f.label, f.label_ar, '', f.sort_order, f.required, true, true, '[]'::jsonb
FROM "datasets" d
JOIN (VALUES
  ('business_number', 'text', 'Conversation ID', 'رقم المحادثة', 10, true),
  ('subject', 'text', 'Subject', 'الموضوع', 20, true),
  ('status', 'text', 'Status', 'الحالة', 30, true),
  ('customer_id', 'reference', 'Customer', 'العميل', 40, false)
) AS f(key, data_type, label, label_ar, sort_order, required) ON true
WHERE d."key" = 'conversation'
  AND NOT EXISTS (SELECT 1 FROM "fields" existing WHERE existing."dataset_id" = d."id" AND existing."key" = f.key);
--> statement-breakpoint
INSERT INTO "fields" ("dataset_id", "key", "data_type", "source_kind", "label", "label_ar", "description", "sort_order", "required", "read_only", "protected", "options")
SELECT d."id", f.key, f.data_type, 'context', f.label, f.label_ar, '', f.sort_order, true, true, true, '[]'::jsonb
FROM "datasets" d
JOIN (VALUES
  ('ticket_number', 'text', 'Ticket number', 'رقم التذكرة', 10),
  ('subject', 'text', 'Subject', 'الموضوع', 20),
  ('status', 'text', 'Status', 'الحالة', 30),
  ('priority', 'text', 'Priority', 'الأولوية', 40),
  ('customer_id', 'reference', 'Customer', 'العميل', 50)
) AS f(key, data_type, label, label_ar, sort_order) ON true
WHERE d."key" = 'ticket'
  AND NOT EXISTS (SELECT 1 FROM "fields" existing WHERE existing."dataset_id" = d."id" AND existing."key" = f.key);
