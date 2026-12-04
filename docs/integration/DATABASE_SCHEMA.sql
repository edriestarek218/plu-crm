-- Sales-operations tables from migration 0012_phase09.
-- Do not apply this file on its own. The executable migration also creates
-- row-level security, grants to plu_app, dataset fields, and permission rows.
-- The full schema is plu/web/drizzle in journal order.
-- app_current_org() is created by an earlier migration.

CREATE TABLE external_order_refs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid DEFAULT app_current_org() NOT NULL,
  source_system text NOT NULL,
  external_order_id text NOT NULL,
  customer_id uuid,
  lead_id uuid,
  department text DEFAULT '' NOT NULL,
  order_date date,
  authorized_value numeric(18, 4),
  order_status text DEFAULT 'requested' NOT NULL,
  execution_status text DEFAULT '' NOT NULL,
  invoice_reference text DEFAULT '' NOT NULL,
  source_version text DEFAULT '' NOT NULL,
  authoritative boolean DEFAULT false NOT NULL,
  last_synced_at timestamp with time zone,
  created_by uuid,
  record_version integer DEFAULT 1 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX external_order_refs_identity ON external_order_refs (organization_id, source_system, external_order_id);

CREATE TABLE operational_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid DEFAULT app_current_org() NOT NULL,
  department text DEFAULT '' NOT NULL,
  employee_id uuid,
  customer_id uuid,
  lead_id uuid,
  external_order_ref_id uuid,
  evidence_type text NOT NULL,
  occurred_at timestamp with time zone DEFAULT now() NOT NULL,
  notes text DEFAULT '' NOT NULL,
  reviewer_id uuid,
  review_outcome text DEFAULT '' NOT NULL,
  record_version integer DEFAULT 1 NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE operational_handovers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid DEFAULT app_current_org() NOT NULL,
  department text DEFAULT '' NOT NULL,
  lead_id uuid,
  external_order_ref_id uuid,
  handover_status text DEFAULT 'pending' NOT NULL,
  evidence_note text DEFAULT '' NOT NULL,
  completed_at timestamp with time zone,
  actor_id uuid,
  record_version integer DEFAULT 1 NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL,
  updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE sales_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid DEFAULT app_current_org() NOT NULL,
  scope text NOT NULL,
  employee_id uuid,
  department text DEFAULT '' NOT NULL,
  period_label text NOT NULL,
  target_type text NOT NULL,
  target_value numeric(18, 4) NOT NULL,
  version integer DEFAULT 1 NOT NULL,
  status text DEFAULT 'draft' NOT NULL,
  record_version integer DEFAULT 1 NOT NULL,
  created_by uuid,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX sales_targets_version ON sales_targets (organization_id, scope, department, period_label, target_type, version, employee_id) NULLS NOT DISTINCT;

CREATE TABLE integration_outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  organization_id uuid DEFAULT app_current_org() NOT NULL,
  event_type text NOT NULL,
  source_application text DEFAULT 'plu' NOT NULL,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  entity_version integer NOT NULL,
  correlation_id text NOT NULL,
  dedup_key text NOT NULL,
  payload jsonb DEFAULT '{}'::jsonb NOT NULL,
  created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX integration_outbox_dedup ON integration_outbox (organization_id, dedup_key);
