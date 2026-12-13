# Relational database schema

Generated from the applied Drizzle migrations in `web/drizzle` (`0000_init` through `0023_whatsapp_order_requests`). PostgreSQL, multi-tenant with row-level security.

**106 tables** in 12 areas.

## Conventions

- Almost every table has `organization_id` referencing `organizations(id)`, and row-level security restricts rows to the current organization (`app_current_org()`). That link is omitted from the diagrams to keep them readable.
- Solid lines (`--`) are foreign keys enforced by the database. Many CRM tables use composite keys `(x_id, organization_id)` so a row can only reference a row in the same tenant.
- Dotted lines (`..`) are logical references: a `*_id` column that points at another table by naming convention but has no foreign-key constraint.
- Audit columns that point at `users` (`created_by`, `approved_by`, `actor_id`, and similar) are listed in the tables but not drawn.
- Polymorphic columns (`record_id`, `entity_id`, `subject_id`, `external_id`) can point to different tables and are not drawn.

## Area overview

```mermaid
flowchart LR
  A0["Tenancy, users and access<br/>14 tables"]
  A1["Dynamic data model (column manager)<br/>8 tables"]
  A2["Equation studio (formulas and calculations)<br/>11 tables"]
  A3["Import and data exchange<br/>8 tables"]
  A4["CRM: customers, leads, pipeline, tasks<br/>12 tables"]
  A5["Communications (WhatsApp inbox)<br/>14 tables"]
  A6["Support tickets<br/>9 tables"]
  A7["Sales invoices, finance and payroll<br/>11 tables"]
  A8["Sales operations<br/>5 tables"]
  A9["KPIs and operations control<br/>6 tables"]
  A10["Marketing and partners<br/>4 tables"]
  A11["Platform infrastructure<br/>4 tables"]
  A0 --> A4
  A0 --> A5
  A0 --> A6
  A0 --> A7
  A0 --> A8
  A0 --> A9
  A1 --> A2
  A3 --> A7
  A4 --> A5
  A4 --> A6
  A4 --> A7
  A4 --> A8
  A4 --> A10
  A5 --> A6
  A6 --> A5
  A7 --> A2
  A7 --> A4
```

Arrows point from the referenced area to the area that holds the reference.

## Tenancy, users and access

```mermaid
erDiagram
  organizations {
    uuid id PK
    text key
    text name
    boolean synthetic
    timestamptz created_at
    text reporting_timezone
    integer active_user_limit
  }
  users {
    uuid id PK
    text email
    text name
    text password_hash
    boolean active
    boolean must_change_password
    timestamptz password_expires_at
  }
  organization_memberships {
    uuid organization_id PK,FK
    uuid user_id PK,FK
  }
  roles {
    uuid id PK
    text code
    text label
    uuid organization_id FK
  }
  user_roles {
    uuid user_id PK,FK
    uuid role_id PK,FK
  }
  permission_grants {
    uuid id PK
    uuid organization_id FK
    uuid role_id FK
    text resource
    text action
  }
  departments {
    uuid id PK
    uuid organization_id FK
    text key
    text name
  }
  teams {
    uuid id PK
    uuid organization_id
    text name
    timestamptz created_at
  }
  employees {
    uuid id PK
    uuid organization_id FK
    uuid user_id FK
    uuid department_id FK
    text display_name
    boolean confidential
    uuid team_id FK
    uuid manager_employee_id FK
  }
  brand_settings {
    uuid organization_id PK,FK
    text product_name
    text attribution
    text logo_url
    boolean name_legally_cleared
  }
  auth_sessions {
    uuid id PK
    uuid user_id FK
    timestamptz created_at
    timestamptz last_seen_at
    timestamptz expires_at
    timestamptz revoked_at
  }
  saved_views {
    uuid id PK
    uuid organization_id FK
    uuid user_id FK
    text dataset_key
    text name
    jsonb filters
    jsonb column_keys
    text view_mode
    timestamptz updated_at
  }
  dashboard_preferences {
    uuid organization_id PK
    uuid user_id PK
    jsonb hidden
    text range_key
    text comparison_key
  }
  audit_events {
    uuid id PK
    uuid actor_id FK
    text action
    text entity
    text entity_id
    jsonb before
    jsonb after
    timestamptz created_at
    uuid organization_id FK
  }
  roles ||--o{ user_roles : "role_id"
  roles ||--o{ permission_grants : "role_id"
  departments ||--o{ employees : "department_id"
  teams ||--o{ employees : "team_id"
  employees |o--o{ employees : "manager_employee_id"
```

| Table | Primary key | References |
|---|---|---|
| `organizations` | id | — |
| `users` | id | — |
| `organization_memberships` | organization_id, user_id | `organization_id` → organizations<br>`user_id` → users |
| `roles` | id | `organization_id` → organizations |
| `user_roles` | user_id, role_id | `user_id` → users<br>`role_id` → roles |
| `permission_grants` | id | `organization_id` → organizations<br>`role_id` → roles |
| `departments` | id | `organization_id` → organizations |
| `teams` | id | — |
| `employees` | id | `organization_id` → organizations<br>`user_id` → users<br>`department_id` → departments<br>`team_id` → teams<br>`manager_employee_id` → employees |
| `brand_settings` | organization_id | `organization_id` → organizations |
| `auth_sessions` | id | `user_id` → users |
| `saved_views` | id | `organization_id` → organizations<br>`user_id` → users |
| `dashboard_preferences` | organization_id, user_id | `user_id` ⇢ users (logical) |
| `audit_events` | id | `actor_id` → users<br>`organization_id` → organizations |

## Dynamic data model (column manager)

```mermaid
erDiagram
  datasets {
    uuid id PK
    text key
    text name
    uuid organization_id FK
    text name_ar
  }
  fields {
    uuid id PK
    uuid dataset_id FK
    text key
    text data_type
    text source_kind
    text label
    text description
    integer sort_order
    boolean hidden
    boolean required
    boolean archived
    text label_ar
    boolean read_only
    boolean protected
    text default_text
    jsonb validation
    jsonb options
    text reference_dataset_key
    timestamptz archived_at
  }
  field_permissions {
    uuid id PK
    uuid organization_id FK
    uuid field_id FK
    text role_code
    boolean can_read
    boolean can_write
  }
  field_revisions {
    uuid id PK
    uuid organization_id FK
    uuid field_id FK
    uuid actor_id FK
    text action
    jsonb before
    jsonb after
    timestamptz created_at
  }
  field_values {
    uuid id PK
    uuid organization_id FK
    uuid field_id FK
    uuid record_id
    text value_text
    text value_long_text
    integer value_integer
    numeric value_decimal
    boolean value_boolean
    date value_date
    timestamptz value_timestamp
    jsonb value_options
    integer record_version
  }
  page_configs {
    uuid id PK
    text page_key
    uuid dataset_id FK
    text title
    uuid organization_id FK
  }
  external_source_references {
    uuid id PK
    uuid organization_id FK
    text dataset_key
    uuid record_id
    text source_label
    text canonical_field_key
    text external_value
  }
  import_field_mappings {
    uuid id PK
    uuid organization_id FK
    uuid dataset_id FK
    text canonical_field_key
    text source_header
    text source_column
    text source_workbook
    text source_sheet
  }
  datasets ||--o{ fields : "dataset_id"
  fields ||--o{ field_permissions : "field_id"
  fields ||--o{ field_revisions : "field_id"
  fields ||--o{ field_values : "field_id"
  datasets ||--o{ page_configs : "dataset_id"
  datasets ||--o{ import_field_mappings : "dataset_id"
```

| Table | Primary key | References |
|---|---|---|
| `datasets` | id | `organization_id` → organizations |
| `fields` | id | `dataset_id` → datasets |
| `field_permissions` | id | `organization_id` → organizations<br>`field_id` → fields |
| `field_revisions` | id | `organization_id` → organizations<br>`field_id` → fields<br>`actor_id` → users |
| `field_values` | id | `organization_id` → organizations<br>`field_id` → fields |
| `page_configs` | id | `dataset_id` → datasets<br>`organization_id` → organizations |
| `external_source_references` | id | `organization_id` → organizations |
| `import_field_mappings` | id | `organization_id` → organizations<br>`dataset_id` → datasets |

## Equation studio (formulas and calculations)

```mermaid
erDiagram
  formulas {
    uuid id PK
    uuid dataset_id FK
    text key
    text name
    text description
    text output_field_key
    text status
    uuid published_version_id
    uuid organization_id FK
    text name_ar
  }
  formula_versions {
    uuid id PK
    uuid formula_id FK
    integer version
    text expression
    text original_formula
    text source_workbook
    text source_sheet
    text source_cell
    text status
    timestamptz created_at
    timestamptz approved_at
    uuid approved_by FK
    text approval_note
  }
  formula_dependencies {
    uuid id PK
    uuid version_id FK
    text field_key
  }
  formula_test_cases {
    uuid id PK
    uuid formula_id FK
    text description
    jsonb inputs
    text expected_output
  }
  formula_test_results {
    uuid id PK
    uuid test_case_id FK
    uuid formula_version_id FK
    text actual_output
    text difference
    boolean passed
    timestamptz created_at
  }
  formula_events {
    uuid id PK
    uuid organization_id FK
    uuid formula_id FK
    uuid actor_id FK
    text action
    jsonb detail
    timestamptz created_at
  }
  calculation_snapshots {
    uuid id PK
    uuid invoice_id FK
    text field_key
    uuid formula_version_id FK
    numeric result_numeric
    text result_text
    timestamptz calculated_at
    jsonb input_snapshot
  }
  current_calculations {
    uuid invoice_id PK,FK
    text field_key PK
    uuid formula_version_id FK
    numeric result_numeric
    text result_text
    timestamptz calculated_at
    jsonb input_snapshot
  }
  calculation_results {
    uuid id PK
    uuid organization_id FK
    text dataset_key
    uuid record_id
    uuid formula_id FK
    uuid formula_version_id FK
    text field_key
    numeric result_numeric
    text result_text
    text status
    text error_message
    jsonb input_snapshot
    timestamptz calculated_at
  }
  calculation_result_history {
    uuid id PK
    uuid organization_id FK
    text dataset_key
    uuid record_id
    uuid formula_id FK
    uuid formula_version_id FK
    text field_key
    numeric result_numeric
    text result_text
    text status
    text error_message
    jsonb input_snapshot
    timestamptz calculated_at
  }
  calculation_period_locks {
    uuid id PK
    uuid organization_id FK
    text dataset_key
    date period_start
    date period_end
    text note
    uuid locked_by FK
    timestamptz locked_at
  }
  datasets ||--o{ formulas : "dataset_id"
  formula_versions ||..o{ formulas : "published_version_id"
  formulas ||--o{ formula_versions : "formula_id"
  formula_versions ||--o{ formula_dependencies : "version_id"
  formulas ||--o{ formula_test_cases : "formula_id"
  formula_test_cases ||--o{ formula_test_results : "test_case_id"
  formula_versions ||--o{ formula_test_results : "formula_version_id"
  formulas ||--o{ formula_events : "formula_id"
  sales_invoices ||--o{ calculation_snapshots : "invoice_id"
  formula_versions ||--o{ calculation_snapshots : "formula_version_id"
  sales_invoices ||--o{ current_calculations : "invoice_id"
  formula_versions ||--o{ current_calculations : "formula_version_id"
  formulas ||--o{ calculation_results : "formula_id"
  formula_versions ||--o{ calculation_results : "formula_version_id"
  formulas ||--o{ calculation_result_history : "formula_id"
  formula_versions ||--o{ calculation_result_history : "formula_version_id"
```

Tables from other areas shown without columns: `datasets`, `sales_invoices`.

| Table | Primary key | References |
|---|---|---|
| `formulas` | id | `dataset_id` → datasets<br>`organization_id` → organizations<br>`published_version_id` ⇢ formula_versions (logical) |
| `formula_versions` | id | `formula_id` → formulas<br>`approved_by` → users |
| `formula_dependencies` | id | `version_id` → formula_versions |
| `formula_test_cases` | id | `formula_id` → formulas |
| `formula_test_results` | id | `test_case_id` → formula_test_cases<br>`formula_version_id` → formula_versions |
| `formula_events` | id | `organization_id` → organizations<br>`formula_id` → formulas<br>`actor_id` → users |
| `calculation_snapshots` | id | `invoice_id` → sales_invoices<br>`formula_version_id` → formula_versions |
| `current_calculations` | invoice_id, field_key | `invoice_id` → sales_invoices<br>`formula_version_id` → formula_versions |
| `calculation_results` | id | `organization_id` → organizations<br>`formula_id` → formulas<br>`formula_version_id` → formula_versions |
| `calculation_result_history` | id | `organization_id` → organizations<br>`formula_id` → formulas<br>`formula_version_id` → formula_versions |
| `calculation_period_locks` | id | `organization_id` → organizations<br>`locked_by` → users |

## Import and data exchange

```mermaid
erDiagram
  import_batches {
    uuid id PK
    text department
    text file_name
    uuid actor_id FK
    text status
    timestamptz created_at
    uuid organization_id FK
  }
  import_batch_rows {
    uuid id PK
    uuid batch_id FK
    integer source_row
    jsonb payload
    jsonb errors
    boolean duplicate_in_file
    integer existing_count
  }
  import_quarantine_rows {
    uuid id PK
    uuid organization_id FK
    uuid import_batch_id
    text source_workbook
    text source_sheet
    integer source_row
    text entity_hint
    jsonb payload
    text reason
    text status
    timestamptz created_at
    timestamptz resolved_at
  }
  exchange_profiles {
    uuid id PK
    uuid organization_id FK
    text dataset_key
    text name
    text source_label
    text file_format
    integer header_row
    text worksheet
    jsonb identity_fields
    jsonb defaults
    text import_mode
    integer version
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
  }
  exchange_profile_fields {
    uuid id PK
    uuid organization_id FK
    uuid profile_id FK
    integer version
    text source_header
    text field_key
    boolean required
  }
  exchange_profile_events {
    uuid id PK
    uuid organization_id FK
    uuid profile_id FK
    integer version
    uuid actor_id FK
    text action
    timestamptz created_at
  }
  exchange_jobs {
    uuid id PK
    uuid organization_id FK
    text dataset_key
    uuid profile_id FK
    integer profile_version
    uuid actor_id FK
    text direction
    text file_name
    text file_token
    text source_label
    text import_mode
    text status
    jsonb summary
    jsonb errors
    text calculation_status
    timestamptz created_at
    timestamptz payload_deleted_at
  }
  exchange_job_rows {
    uuid id PK
    uuid organization_id FK
    uuid job_id FK
    integer source_row
    jsonb payload
    text action
    text reason
    integer match_count
  }
  import_batches ||--o{ import_batch_rows : "batch_id"
  import_batches ||..o{ import_quarantine_rows : "import_batch_id"
  exchange_profiles ||--o{ exchange_profile_fields : "profile_id"
  exchange_profiles ||--o{ exchange_profile_events : "profile_id"
  exchange_profiles ||--o{ exchange_jobs : "profile_id"
  exchange_jobs ||--o{ exchange_job_rows : "job_id"
```

| Table | Primary key | References |
|---|---|---|
| `import_batches` | id | `actor_id` → users<br>`organization_id` → organizations |
| `import_batch_rows` | id | `batch_id` → import_batches |
| `import_quarantine_rows` | id | `organization_id` → organizations<br>`import_batch_id` ⇢ import_batches (logical) |
| `exchange_profiles` | id | `organization_id` → organizations<br>`created_by` → users |
| `exchange_profile_fields` | id | `organization_id` → organizations<br>`profile_id` → exchange_profiles |
| `exchange_profile_events` | id | `organization_id` → organizations<br>`profile_id` → exchange_profiles<br>`actor_id` → users |
| `exchange_jobs` | id | `organization_id` → organizations<br>`profile_id` → exchange_profiles<br>`actor_id` → users |
| `exchange_job_rows` | id | `organization_id` → organizations<br>`job_id` → exchange_jobs |

## CRM: customers, leads, pipeline, tasks

```mermaid
erDiagram
  customers {
    uuid id PK
    uuid organization_id FK
    text kind
    text display_name
    text status
    text email
    text email_normalized
    text phone
    text phone_normalized
    text preferred_language
    uuid assigned_employee_id FK
    uuid department_id FK
    text acquisition_source
    jsonb tags
    jsonb communication_preferences
    timestamptz archived_at
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
    integer record_version
  }
  contacts {
    uuid id PK
    uuid organization_id FK
    uuid customer_id FK
    text name
    text job_title
    text email
    text email_normalized
    text phone
    text phone_normalized
    boolean is_primary
    jsonb communication_preferences
    timestamptz archived_at
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
    integer record_version
  }
  customer_external_refs {
    uuid id PK
    uuid organization_id FK
    uuid customer_id FK
    text source_label
    text external_id
    text entity_type
    text provenance
    timestamptz created_at
  }
  customer_activities {
    uuid id PK
    uuid organization_id FK
    uuid customer_id FK
    uuid contact_id
    text kind
    text event_type
    text body
    uuid actor_id FK
    timestamptz created_at
    timestamptz updated_at
    uuid lead_id
    uuid task_id
    uuid follow_up_id
  }
  pipelines {
    uuid id PK
    uuid organization_id FK
    text key
    text name
    text name_ar
    uuid department_id FK
    timestamptz archived_at
    timestamptz created_at
  }
  pipeline_stages {
    uuid id PK
    uuid organization_id FK
    uuid pipeline_id FK
    text key
    text name
    text name_ar
    integer sort_order
    text kind
    timestamptz archived_at
  }
  lead_counters {
    uuid organization_id PK,FK
    integer next_value
  }
  leads {
    uuid id PK
    uuid organization_id FK
    text business_number
    text imported_lead_id
    uuid customer_id FK
    uuid contact_id
    uuid department_id FK
    uuid assigned_employee_id FK
    uuid pipeline_id FK
    uuid stage_id FK
    text title
    text description
    text source
    text status
    text priority
    numeric estimated_value
    text currency
    date expected_close
    date next_follow_up
    text lost_reason
    jsonb tags
    timestamptz archived_at
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
    integer record_version
  }
  lead_stage_events {
    uuid id PK
    uuid organization_id FK
    uuid lead_id FK
    uuid from_stage_id
    uuid to_stage_id
    text reason
    uuid actor_id FK
    timestamptz created_at
  }
  tasks {
    uuid id PK
    uuid organization_id FK
    text title
    text description
    uuid customer_id FK
    uuid lead_id FK
    uuid assigned_employee_id FK
    date due_on
    text priority
    text status
    timestamptz completed_at
    text notes
    timestamptz archived_at
    uuid created_by FK
    timestamptz created_at
    timestamptz updated_at
    integer record_version
  }
  follow_ups {
    uuid id PK
    uuid organization_id FK
    uuid lead_id FK
    uuid customer_id FK
    uuid employee_id FK
    date scheduled_on
    text method
    text outcome
    text body
    date next_on
    timestamptz completed_at
    uuid created_by FK
    timestamptz created_at
  }
  document_references {
    uuid id PK
    uuid organization_id FK
    uuid customer_id FK
    uuid lead_id FK
    uuid invoice_id FK
    text source_label
    text document_type
    text external_id
    uuid department_id
    date reference_date
    numeric imported_value
    text provenance
    uuid created_by FK
    timestamptz created_at
  }
  employees ||--o{ customers : "assigned_employee_id"
  departments ||--o{ customers : "department_id"
  customers ||--o{ contacts : "customer_id"
  customers ||--o{ customer_external_refs : "customer_id"
  customers ||--o{ customer_activities : "customer_id"
  contacts ||..o{ customer_activities : "contact_id"
  leads ||..o{ customer_activities : "lead_id"
  tasks ||..o{ customer_activities : "task_id"
  follow_ups ||..o{ customer_activities : "follow_up_id"
  departments ||--o{ pipelines : "department_id"
  pipelines ||--o{ pipeline_stages : "pipeline_id"
  customers ||--o{ leads : "customer_id"
  pipelines ||--o{ leads : "pipeline_id"
  pipeline_stages ||--o{ leads : "stage_id"
  employees ||--o{ leads : "assigned_employee_id"
  departments ||--o{ leads : "department_id"
  contacts ||..o{ leads : "contact_id"
  leads ||--o{ lead_stage_events : "lead_id"
  pipeline_stages ||..o{ lead_stage_events : "from_stage_id"
  pipeline_stages ||..o{ lead_stage_events : "to_stage_id"
  customers ||--o{ tasks : "customer_id"
  leads ||--o{ tasks : "lead_id"
  employees ||--o{ tasks : "assigned_employee_id"
  customers ||--o{ follow_ups : "customer_id"
  leads ||--o{ follow_ups : "lead_id"
  employees ||--o{ follow_ups : "employee_id"
  customers ||--o{ document_references : "customer_id"
  leads ||--o{ document_references : "lead_id"
  sales_invoices ||--o{ document_references : "invoice_id"
  departments ||..o{ document_references : "department_id"
```

Tables from other areas shown without columns: `departments`, `employees`, `sales_invoices`.

| Table | Primary key | References |
|---|---|---|
| `customers` | id | `organization_id` → organizations<br>`assigned_employee_id` → employees<br>`department_id` → departments<br>`created_by` → users |
| `contacts` | id | `organization_id` → organizations<br>`customer_id` → customers<br>`created_by` → users |
| `customer_external_refs` | id | `organization_id` → organizations<br>`customer_id` → customers |
| `customer_activities` | id | `organization_id` → organizations<br>`customer_id` → customers<br>`actor_id` → users<br>`contact_id` ⇢ contacts (logical)<br>`lead_id` ⇢ leads (logical)<br>`task_id` ⇢ tasks (logical)<br>`follow_up_id` ⇢ follow_ups (logical) |
| `pipelines` | id | `organization_id` → organizations<br>`department_id` → departments |
| `pipeline_stages` | id | `organization_id` → organizations<br>`pipeline_id` → pipelines |
| `lead_counters` | organization_id | `organization_id` → organizations |
| `leads` | id | `organization_id` → organizations<br>`customer_id,organization_id` → customers<br>`pipeline_id,organization_id` → pipelines<br>`stage_id,organization_id` → pipeline_stages<br>`assigned_employee_id,organization_id` → employees<br>`department_id,organization_id` → departments<br>`created_by` → users<br>`contact_id` ⇢ contacts (logical) |
| `lead_stage_events` | id | `organization_id` → organizations<br>`lead_id` → leads<br>`actor_id` → users<br>`from_stage_id` ⇢ pipeline_stages (logical)<br>`to_stage_id` ⇢ pipeline_stages (logical) |
| `tasks` | id | `organization_id` → organizations<br>`customer_id,organization_id` → customers<br>`lead_id,organization_id` → leads<br>`assigned_employee_id,organization_id` → employees<br>`created_by` → users |
| `follow_ups` | id | `organization_id` → organizations<br>`customer_id,organization_id` → customers<br>`lead_id,organization_id` → leads<br>`employee_id,organization_id` → employees<br>`created_by` → users |
| `document_references` | id | `organization_id` → organizations<br>`customer_id,organization_id` → customers<br>`lead_id,organization_id` → leads<br>`invoice_id,organization_id` → sales_invoices<br>`created_by` → users<br>`department_id` ⇢ departments (logical) |

## Communications (WhatsApp inbox)

```mermaid
erDiagram
  channels {
    uuid id PK
    uuid organization_id
    text key
    text name
    text name_ar
    text channel_type
    uuid department_id
    boolean enabled
    text connection_state
    jsonb capabilities
    timestamptz created_at
  }
  conversation_statuses {
    uuid id PK
    uuid organization_id
    text key
    text name
    text name_ar
    integer sort_order
    text kind
    boolean enabled
  }
  communication_identities {
    uuid id PK
    uuid organization_id FK
    uuid channel_id FK
    uuid customer_id FK
    uuid contact_id
    text participant_key
    text display_label
    text match_status
    text source_note
    timestamptz created_at
    timestamptz updated_at
  }
  identity_link_events {
    uuid id PK
    uuid organization_id
    uuid identity_id
    uuid from_customer_id
    uuid to_customer_id
    uuid actor_id
    text reason
    timestamptz created_at
  }
  conversation_counters {
    uuid organization_id PK
    integer next_value
  }
  conversations {
    uuid id PK
    uuid organization_id FK
    text business_number
    uuid channel_id FK
    uuid customer_id FK
    uuid contact_id
    uuid identity_id
    uuid department_id
    uuid assigned_employee_id
    text subject
    text status
    text priority
    jsonb tags
    timestamptz last_message_at
    timestamptz last_activity_at
    timestamptz resolved_at
    timestamptz archived_at
    integer assignment_version
    uuid created_by
    timestamptz created_at
    timestamptz updated_at
    text handling_mode
  }
  conversation_events {
    uuid id PK
    uuid organization_id
    uuid conversation_id
    text kind
    text from_value
    text to_value
    uuid from_employee_id
    uuid to_employee_id
    uuid actor_id
    text reason
    timestamptz created_at
  }
  conversation_reads {
    uuid organization_id
    uuid conversation_id PK
    uuid user_id PK
    timestamptz last_read_at
  }
  messages {
    uuid id PK
    uuid organization_id FK
    uuid conversation_id FK
    text direction
    text recording_state
    text external_delivery
    text external_ref
    text message_type
    text body
    uuid reply_to_id
    text sender_label
    text provenance
    uuid created_by
    timestamptz created_at
    text actor_kind
    uuid actor_employee_id
    integer ownership_version_at_send
    bigint receipt_sequence
  }
  message_attachments {
    uuid id PK
    uuid organization_id
    uuid message_id
    text file_name
    text content_type
    integer byte_size
    text storage_state
    timestamptz created_at
  }
  internal_notes {
    uuid id PK
    uuid organization_id
    uuid customer_id
    uuid lead_id
    uuid conversation_id
    uuid ticket_id
    text body
    uuid actor_id
    timestamptz created_at
  }
  notifications {
    uuid id PK
    uuid organization_id
    uuid user_id
    text kind
    text record_type
    uuid record_id
    text body
    text dedupe_key
    timestamptz read_at
    timestamptz created_at
  }
  ai_dispatch_jobs {
    uuid id PK
    uuid organization_id
    uuid conversation_id
    integer expected_ownership_version
    text status
    text suggestion_body
    text adapter_key
    uuid created_by
    timestamptz created_at
    timestamptz invalidated_at
    timestamptz dispatched_at
  }
  whatsapp_order_requests {
    uuid id PK
    uuid organization_id FK
    uuid conversation_id FK
    uuid source_message_id FK
    uuid latest_message_id FK
    uuid closed_through_message_id FK
    uuid customer_id FK
    text status
    text department
    text customer_kind
    text requested_product
    text quantity
    text delivery_date
    text city
    text budget
    text budget_currency
    text summary
    text requirements
    text adapter_key
    text reviewed_department
    text reviewed_customer_kind
    text reviewed_product_reference
    uuid reviewed_by FK
    timestamptz closed_at
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  departments ||..o{ channels : "department_id"
  channels ||--o{ communication_identities : "channel_id"
  customers ||--o{ communication_identities : "customer_id"
  contacts ||..o{ communication_identities : "contact_id"
  communication_identities ||..o{ identity_link_events : "identity_id"
  customers ||..o{ identity_link_events : "from_customer_id"
  customers ||..o{ identity_link_events : "to_customer_id"
  customers ||--o{ conversations : "customer_id"
  channels ||--o{ conversations : "channel_id"
  contacts ||..o{ conversations : "contact_id"
  communication_identities ||..o{ conversations : "identity_id"
  departments ||..o{ conversations : "department_id"
  employees ||..o{ conversations : "assigned_employee_id"
  conversations ||..o{ conversation_events : "conversation_id"
  employees ||..o{ conversation_events : "from_employee_id"
  employees ||..o{ conversation_events : "to_employee_id"
  conversations ||..o{ conversation_reads : "conversation_id"
  conversations ||--o{ messages : "conversation_id"
  messages |o..o{ messages : "reply_to_id"
  employees ||..o{ messages : "actor_employee_id"
  messages ||..o{ message_attachments : "message_id"
  customers ||..o{ internal_notes : "customer_id"
  leads ||..o{ internal_notes : "lead_id"
  conversations ||..o{ internal_notes : "conversation_id"
  tickets ||..o{ internal_notes : "ticket_id"
  conversations ||..o{ ai_dispatch_jobs : "conversation_id"
  conversations ||--o{ whatsapp_order_requests : "conversation_id"
  customers ||--o{ whatsapp_order_requests : "customer_id"
  messages ||--o{ whatsapp_order_requests : "source_message_id"
  messages ||--o{ whatsapp_order_requests : "latest_message_id"
  messages ||--o{ whatsapp_order_requests : "closed_through_message_id"
```

Tables from other areas shown without columns: `contacts`, `customers`, `departments`, `employees`, `leads`, `tickets`.

| Table | Primary key | References |
|---|---|---|
| `channels` | id | `department_id` ⇢ departments (logical) |
| `conversation_statuses` | id | — |
| `communication_identities` | id | `channel_id,organization_id` → channels<br>`customer_id,organization_id` → customers<br>`contact_id` ⇢ contacts (logical) |
| `identity_link_events` | id | `identity_id` ⇢ communication_identities (logical)<br>`from_customer_id` ⇢ customers (logical)<br>`to_customer_id` ⇢ customers (logical)<br>`actor_id` ⇢ users (logical) |
| `conversation_counters` | organization_id | — |
| `conversations` | id | `customer_id,organization_id` → customers<br>`channel_id,organization_id` → channels<br>`contact_id` ⇢ contacts (logical)<br>`identity_id` ⇢ communication_identities (logical)<br>`department_id` ⇢ departments (logical)<br>`assigned_employee_id` ⇢ employees (logical)<br>`created_by` ⇢ users (logical) |
| `conversation_events` | id | `conversation_id` ⇢ conversations (logical)<br>`from_employee_id` ⇢ employees (logical)<br>`to_employee_id` ⇢ employees (logical)<br>`actor_id` ⇢ users (logical) |
| `conversation_reads` | conversation_id, user_id | `conversation_id` ⇢ conversations (logical)<br>`user_id` ⇢ users (logical) |
| `messages` | id | `conversation_id,organization_id` → conversations<br>`reply_to_id` ⇢ messages (logical)<br>`created_by` ⇢ users (logical)<br>`actor_employee_id` ⇢ employees (logical) |
| `message_attachments` | id | `message_id` ⇢ messages (logical) |
| `internal_notes` | id | `customer_id` ⇢ customers (logical)<br>`lead_id` ⇢ leads (logical)<br>`conversation_id` ⇢ conversations (logical)<br>`ticket_id` ⇢ tickets (logical)<br>`actor_id` ⇢ users (logical) |
| `notifications` | id | `user_id` ⇢ users (logical) |
| `ai_dispatch_jobs` | id | `conversation_id` ⇢ conversations (logical)<br>`created_by` ⇢ users (logical) |
| `whatsapp_order_requests` | id | `organization_id` → organizations<br>`reviewed_by` → users<br>`conversation_id,organization_id` → conversations<br>`customer_id,organization_id` → customers<br>`source_message_id,organization_id,conversation_id` → messages<br>`latest_message_id,organization_id,conversation_id` → messages<br>`closed_through_message_id,organization_id,conversation_id` → messages |

## Support tickets

```mermaid
erDiagram
  ticket_counters {
    uuid organization_id PK
    integer next_value
  }
  ticket_categories {
    uuid id PK
    uuid organization_id
    text key
    text name
    text name_ar
    integer sort_order
    boolean enabled
  }
  ticket_statuses {
    uuid id PK
    uuid organization_id
    text key
    text name
    text name_ar
    integer sort_order
    text kind
    boolean requires_summary
    boolean enabled
  }
  ticket_priorities {
    uuid id PK
    uuid organization_id
    text key
    text name
    text name_ar
    integer sort_order
    boolean enabled
  }
  tickets {
    uuid id PK
    uuid organization_id FK
    text ticket_number
    uuid customer_id FK
    uuid contact_id
    uuid conversation_id FK
    uuid lead_id FK
    uuid category_id FK
    text subject
    text description
    text source
    uuid department_id
    uuid assigned_employee_id
    text priority
    text status
    date due_on
    timestamptz resolved_at
    timestamptz closed_at
    text resolution_summary
    text reopen_reason
    timestamptz archived_at
    integer assignment_version
    uuid created_by
    timestamptz created_at
    timestamptz updated_at
    jsonb requirements_json
    jsonb missing_fields_json
    text extraction_status
    timestamptz last_extraction_at
  }
  ticket_conversation_links {
    uuid organization_id FK
    uuid ticket_id PK,FK
    uuid conversation_id PK,FK
    timestamptz created_at
  }
  ticket_events {
    uuid id PK
    uuid organization_id
    uuid ticket_id
    text kind
    text from_value
    text to_value
    uuid from_employee_id
    uuid to_employee_id
    uuid actor_id
    text reason
    timestamptz created_at
  }
  ticket_field_provenance {
    uuid id PK
    uuid organization_id FK
    uuid ticket_id FK
    text field_key
    text field_value
    text source_kind
    boolean confirmed_by_human
    uuid message_id
    uuid extraction_job_id
    timestamptz created_at
  }
  ticket_extraction_jobs {
    uuid id PK
    uuid organization_id FK
    uuid conversation_id FK
    uuid ticket_id
    uuid message_id
    text external_message_ref
    text adapter_key
    text status
    text request_fingerprint
    jsonb extracted_json
    jsonb missing_fields_json
    text error_text
    timestamptz created_at
    timestamptz completed_at
  }
  customers ||--o{ tickets : "customer_id"
  leads ||--o{ tickets : "lead_id"
  conversations ||--o{ tickets : "conversation_id"
  ticket_categories ||--o{ tickets : "category_id"
  contacts ||..o{ tickets : "contact_id"
  departments ||..o{ tickets : "department_id"
  employees ||..o{ tickets : "assigned_employee_id"
  tickets ||--o{ ticket_conversation_links : "ticket_id"
  conversations ||--o{ ticket_conversation_links : "conversation_id"
  tickets ||..o{ ticket_events : "ticket_id"
  employees ||..o{ ticket_events : "from_employee_id"
  employees ||..o{ ticket_events : "to_employee_id"
  tickets ||--o{ ticket_field_provenance : "ticket_id"
  messages ||..o{ ticket_field_provenance : "message_id"
  ticket_extraction_jobs ||..o{ ticket_field_provenance : "extraction_job_id"
  conversations ||--o{ ticket_extraction_jobs : "conversation_id"
  tickets ||..o{ ticket_extraction_jobs : "ticket_id"
  messages ||..o{ ticket_extraction_jobs : "message_id"
```

Tables from other areas shown without columns: `contacts`, `conversations`, `customers`, `departments`, `employees`, `leads`, `messages`.

| Table | Primary key | References |
|---|---|---|
| `ticket_counters` | organization_id | — |
| `ticket_categories` | id | — |
| `ticket_statuses` | id | — |
| `ticket_priorities` | id | — |
| `tickets` | id | `customer_id,organization_id` → customers<br>`lead_id,organization_id` → leads<br>`conversation_id,organization_id` → conversations<br>`category_id,organization_id` → ticket_categories<br>`contact_id` ⇢ contacts (logical)<br>`department_id` ⇢ departments (logical)<br>`assigned_employee_id` ⇢ employees (logical)<br>`created_by` ⇢ users (logical) |
| `ticket_conversation_links` | ticket_id, conversation_id | `ticket_id,organization_id` → tickets<br>`conversation_id,organization_id` → conversations |
| `ticket_events` | id | `ticket_id` ⇢ tickets (logical)<br>`from_employee_id` ⇢ employees (logical)<br>`to_employee_id` ⇢ employees (logical)<br>`actor_id` ⇢ users (logical) |
| `ticket_field_provenance` | id | `ticket_id,organization_id` → tickets<br>`message_id` ⇢ messages (logical)<br>`extraction_job_id` ⇢ ticket_extraction_jobs (logical) |
| `ticket_extraction_jobs` | id | `conversation_id,organization_id` → conversations<br>`ticket_id` ⇢ tickets (logical)<br>`message_id` ⇢ messages (logical) |

## Sales invoices, finance and payroll

```mermaid
erDiagram
  sales_invoices {
    uuid id PK
    text department
    text invoice_number
    text lead_id
    text order_date
    numeric subtotal
    numeric total_discount
    numeric delivery_customer_charge
    numeric amount
    numeric material_packaging_cost
    numeric ososs_provisional_net_profit
    text ososs_customer_id
    numeric actual_delivery_expense
    numeric other_direct_expenses
    uuid import_batch_id FK
    text source_sheet
    integer source_row
    timestamptz created_at
    timestamptz updated_at
    uuid organization_id FK
    text external_customer_id
    text source_system
    uuid customer_id FK
    uuid crm_lead_id FK
    text invoice_date
    text execution_date
    date financial_completion_on
    text review_state
    text period_assignment
    text reporting_period
    integer record_version
    text disposition
    text disposition_reason
    text disposition_evidence
    uuid disposition_by FK
    timestamptz disposition_at
    uuid superseded_by_invoice_id FK
    text source_fingerprint
    timestamptz source_imported_at
  }
  chocolate_sales_lines {
    uuid id PK
    uuid organization_id FK
    text department
    text invoice_number
    uuid sales_invoice_id
    text lead_reference
    text product_name
    numeric quantity
    numeric net_sales
    text salesperson
    text external_line_key
    uuid import_batch_id
    text source_sheet
    integer source_row
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  expected_invoices {
    uuid id PK
    uuid organization_id FK
    text department
    text expected_reference
    text lead_reference
    text salesperson
    numeric expected_amount
    date expected_on
    text manager_approval_reference
    integer imported_match_count
    text source_system
    text source_sheet
    integer source_row
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  reconciliation_cases {
    uuid id PK
    uuid organization_id FK
    uuid expected_invoice_id FK
    uuid sales_invoice_id
    text state
    integer match_count
    text match_basis
    numeric expected_amount
    numeric imported_amount
    text notes
    uuid reviewer_id
    integer record_version
    timestamptz resolved_at
    timestamptz created_at
    timestamptz updated_at
  }
  finance_exceptions {
    uuid id PK
    uuid organization_id FK
    uuid invoice_id FK
    uuid expected_invoice_id
    text category
    text severity
    text source_rule
    text status
    uuid assigned_to
    text resolution_notes
    timestamptz detected_at
    timestamptz resolved_at
    integer record_version
  }
  finance_exception_events {
    uuid id PK
    uuid organization_id FK
    uuid exception_id FK
    uuid actor_id
    text action
    text note
    timestamptz created_at
  }
  finance_approvals {
    uuid id PK
    uuid organization_id FK
    text subject_type
    uuid subject_id
    text action
    text state
    text notes
    text rejection_reason
    text reopen_reason
    uuid reviewer_id
    integer record_version
    jsonb formula_versions
    jsonb input_snapshot
    jsonb result_snapshot
    text reporting_period
    uuid supersedes_id
    text idempotency_key
    timestamptz created_at
  }
  invoice_duplicate_groups {
    uuid id PK
    uuid organization_id FK
    text department
    text invoice_number
    text status
    integer member_count
    integer effective_count
    text note
    uuid resolved_by FK
    timestamptz resolved_at
    integer record_version
    timestamptz detected_at
    timestamptz updated_at
  }
  invoice_duplicate_events {
    uuid id PK
    uuid organization_id FK
    uuid group_id FK
    uuid invoice_id FK
    uuid actor_id FK
    text action
    text reason
    text evidence
    jsonb before
    jsonb after
    timestamptz created_at
  }
  owner_payroll_rows {
    uuid id PK
    uuid organization_id FK
    uuid employee_id FK
    date period_month
    text department
    text employee_name
    text role_label
    numeric salary_payable
    numeric approved_additions
    numeric approved_deductions
    numeric sales_variable_pay
    numeric backend_bonus
    numeric final_payroll
    text month_locked
    text incentive_verified
    text owner_approval
    text payroll_status
    date transfer_date
    text transfer_reference
    text notes
    text source_workbook
    text source_sheet
    integer source_row
    uuid import_batch_id
    text validation_status
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  owner_month_end_rows {
    uuid id PK
    uuid organization_id FK
    date period_month
    text department
    numeric target_egp
    numeric verified_revenue_egp
    numeric achievement_pct
    numeric commissionable_gp_egp
    numeric kpi_score_pct
    numeric kpi_reward_egp
    numeric sales_commission_egp
    numeric total_variable_pay_egp
    numeric post_incentive_net_profit_egp
    numeric post_incentive_margin_pct
    text owner_approved_source
    text control_status
    text month_locked
    text source_workbook
    text source_sheet
    integer source_row
    uuid import_batch_id
    text value_provenance
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  import_batches ||--o{ sales_invoices : "import_batch_id"
  customers ||--o{ sales_invoices : "customer_id"
  leads ||--o{ sales_invoices : "crm_lead_id"
  sales_invoices |o--o{ sales_invoices : "superseded_by_invoice_id"
  leads ||..o{ sales_invoices : "lead_id"
  sales_invoices ||..o{ chocolate_sales_lines : "sales_invoice_id"
  import_batches ||..o{ chocolate_sales_lines : "import_batch_id"
  expected_invoices ||--o{ reconciliation_cases : "expected_invoice_id"
  sales_invoices ||..o{ reconciliation_cases : "sales_invoice_id"
  sales_invoices ||--o{ finance_exceptions : "invoice_id"
  expected_invoices ||..o{ finance_exceptions : "expected_invoice_id"
  finance_exceptions ||--o{ finance_exception_events : "exception_id"
  finance_approvals |o..o{ finance_approvals : "supersedes_id"
  invoice_duplicate_groups ||--o{ invoice_duplicate_events : "group_id"
  sales_invoices ||--o{ invoice_duplicate_events : "invoice_id"
  employees ||--o{ owner_payroll_rows : "employee_id"
  import_batches ||..o{ owner_payroll_rows : "import_batch_id"
  import_batches ||..o{ owner_month_end_rows : "import_batch_id"
```

Tables from other areas shown without columns: `customers`, `employees`, `import_batches`, `leads`.

| Table | Primary key | References |
|---|---|---|
| `sales_invoices` | id | `import_batch_id` → import_batches<br>`organization_id` → organizations<br>`customer_id,organization_id` → customers<br>`crm_lead_id,organization_id` → leads<br>`disposition_by` → users<br>`superseded_by_invoice_id` → sales_invoices<br>`lead_id` ⇢ leads (logical) |
| `chocolate_sales_lines` | id | `organization_id` → organizations<br>`sales_invoice_id` ⇢ sales_invoices (logical)<br>`import_batch_id` ⇢ import_batches (logical) |
| `expected_invoices` | id | `organization_id` → organizations |
| `reconciliation_cases` | id | `organization_id` → organizations<br>`expected_invoice_id` → expected_invoices<br>`sales_invoice_id` ⇢ sales_invoices (logical)<br>`reviewer_id` ⇢ users (logical) |
| `finance_exceptions` | id | `organization_id` → organizations<br>`invoice_id` → sales_invoices<br>`expected_invoice_id` ⇢ expected_invoices (logical) |
| `finance_exception_events` | id | `organization_id` → organizations<br>`exception_id` → finance_exceptions<br>`actor_id` ⇢ users (logical) |
| `finance_approvals` | id | `organization_id` → organizations<br>`reviewer_id` ⇢ users (logical)<br>`supersedes_id` ⇢ finance_approvals (logical) |
| `invoice_duplicate_groups` | id | `organization_id` → organizations<br>`resolved_by` → users |
| `invoice_duplicate_events` | id | `organization_id` → organizations<br>`group_id` → invoice_duplicate_groups<br>`invoice_id` → sales_invoices<br>`actor_id` → users |
| `owner_payroll_rows` | id | `organization_id` → organizations<br>`employee_id` → employees<br>`import_batch_id` ⇢ import_batches (logical) |
| `owner_month_end_rows` | id | `organization_id` → organizations<br>`import_batch_id` ⇢ import_batches (logical) |

## Sales operations

```mermaid
erDiagram
  external_order_refs {
    uuid id PK
    uuid organization_id
    text source_system
    text external_order_id
    uuid customer_id
    uuid lead_id
    text department
    date order_date
    numeric authorized_value
    text order_status
    text execution_status
    text invoice_reference
    text source_version
    boolean authoritative
    timestamptz last_synced_at
    uuid created_by
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  operational_evidence {
    uuid id PK
    uuid organization_id
    text department
    uuid employee_id
    uuid customer_id
    uuid lead_id
    uuid external_order_ref_id
    text evidence_type
    timestamptz occurred_at
    text notes
    uuid reviewer_id
    text review_outcome
    integer record_version
    uuid created_by
    timestamptz created_at
  }
  operational_handovers {
    uuid id PK
    uuid organization_id
    text department
    uuid lead_id
    uuid external_order_ref_id
    text handover_status
    text evidence_note
    timestamptz completed_at
    uuid actor_id
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  sales_targets {
    uuid id PK
    uuid organization_id
    text scope
    uuid employee_id
    text department
    text period_label
    text target_type
    numeric target_value
    integer version
    text status
    integer record_version
    uuid created_by
    timestamptz created_at
  }
  integration_outbox {
    uuid id PK
    uuid organization_id
    text event_type
    text source_application
    text entity_type
    uuid entity_id
    integer entity_version
    text correlation_id
    text dedup_key
    jsonb payload
    timestamptz created_at
  }
  customers ||..o{ external_order_refs : "customer_id"
  leads ||..o{ external_order_refs : "lead_id"
  employees ||..o{ operational_evidence : "employee_id"
  customers ||..o{ operational_evidence : "customer_id"
  leads ||..o{ operational_evidence : "lead_id"
  external_order_refs ||..o{ operational_evidence : "external_order_ref_id"
  leads ||..o{ operational_handovers : "lead_id"
  external_order_refs ||..o{ operational_handovers : "external_order_ref_id"
  employees ||..o{ sales_targets : "employee_id"
```

Tables from other areas shown without columns: `customers`, `employees`, `leads`.

| Table | Primary key | References |
|---|---|---|
| `external_order_refs` | id | `customer_id` ⇢ customers (logical)<br>`lead_id` ⇢ leads (logical)<br>`created_by` ⇢ users (logical) |
| `operational_evidence` | id | `employee_id` ⇢ employees (logical)<br>`customer_id` ⇢ customers (logical)<br>`lead_id` ⇢ leads (logical)<br>`external_order_ref_id` ⇢ external_order_refs (logical)<br>`reviewer_id` ⇢ users (logical)<br>`created_by` ⇢ users (logical) |
| `operational_handovers` | id | `lead_id` ⇢ leads (logical)<br>`external_order_ref_id` ⇢ external_order_refs (logical)<br>`actor_id` ⇢ users (logical) |
| `sales_targets` | id | `employee_id` ⇢ employees (logical)<br>`created_by` ⇢ users (logical) |
| `integration_outbox` | id | — |

## KPIs and operations control

```mermaid
erDiagram
  kpi_sets {
    uuid id PK
    uuid organization_id FK
    text code
    text name
    text role_code
    text department
    integer version
    text status
    text source_ref
    text notes
    uuid created_by FK
    uuid submitted_by FK
    timestamptz submitted_at
    uuid approved_by FK
    timestamptz approved_at
    timestamptz activated_at
    timestamptz retired_at
    integer record_version
    timestamptz created_at
  }
  kpi_items {
    uuid id PK
    uuid organization_id FK
    uuid set_id FK
    text key
    text label
    numeric weight
    text metric_key
    numeric target_value
    text target_unit
    text source_ref
    integer sort_order
  }
  kpi_events {
    uuid id PK
    uuid organization_id FK
    uuid set_id FK
    uuid actor_id FK
    text from_status
    text to_status
    text note
    timestamptz created_at
  }
  kpi_snapshots {
    uuid id PK
    uuid organization_id FK
    uuid set_id FK
    integer set_version
    text set_status
    text subject_type
    uuid employee_id FK
    text department
    text period_label
    numeric score
    numeric coverage
    jsonb details
    text status
    uuid recorded_by FK
    timestamptz recorded_at
    uuid reviewed_by FK
    timestamptz reviewed_at
    text review_note
  }
  operational_incidents {
    uuid id PK
    uuid organization_id FK
    text incident_number
    date incident_date
    text lead_ref
    text department
    uuid responsible_employee_id FK
    text incident_type
    text severity
    boolean preventable
    boolean substantiated
    boolean client_complaint
    boolean financial_impact
    boolean manager_verified
    uuid verified_by FK
    timestamptz verified_at
    text notes
    uuid created_by FK
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  event_date_changes {
    uuid id PK
    uuid organization_id FK
    text change_number
    text lead_ref
    text department
    date request_date
    date current_event_date
    date requested_date
    text client_evidence
    boolean approved
    uuid approved_by FK
    timestamptz approved_at
    boolean calendar_updated
    date final_date
    text notes
    uuid created_by FK
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  kpi_sets ||--o{ kpi_items : "set_id"
  kpi_sets ||--o{ kpi_events : "set_id"
  kpi_sets ||--o{ kpi_snapshots : "set_id"
  employees ||--o{ kpi_snapshots : "employee_id"
  employees ||--o{ operational_incidents : "responsible_employee_id"
```

Tables from other areas shown without columns: `employees`.

| Table | Primary key | References |
|---|---|---|
| `kpi_sets` | id | `organization_id` → organizations<br>`created_by` → users<br>`submitted_by` → users<br>`approved_by` → users |
| `kpi_items` | id | `organization_id` → organizations<br>`set_id` → kpi_sets |
| `kpi_events` | id | `organization_id` → organizations<br>`set_id` → kpi_sets<br>`actor_id` → users |
| `kpi_snapshots` | id | `organization_id` → organizations<br>`set_id` → kpi_sets<br>`employee_id` → employees<br>`recorded_by` → users<br>`reviewed_by` → users |
| `operational_incidents` | id | `organization_id` → organizations<br>`responsible_employee_id` → employees<br>`verified_by` → users<br>`created_by` → users |
| `event_date_changes` | id | `organization_id` → organizations<br>`approved_by` → users<br>`created_by` → users |

## Marketing and partners

```mermaid
erDiagram
  marketing_campaigns {
    uuid id PK
    uuid organization_id FK
    text code
    text name
    text channel
    boolean paid
    text department
    date start_date
    date end_date
    numeric budget
    text status
    uuid created_by FK
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  marketing_spend {
    uuid id PK
    uuid organization_id FK
    uuid campaign_id FK
    date month
    numeric amount
    text evidence
    uuid entered_by FK
    boolean finance_verified
    uuid verified_by FK
    timestamptz verified_at
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  lead_attributions {
    uuid id PK
    uuid organization_id FK
    uuid lead_id FK
    uuid campaign_id FK
    text source
    text channel
    boolean paid
    text evidence
    uuid verified_by FK
    timestamptz verified_at
    integer record_version
  }
  partner_cases {
    uuid id PK
    uuid organization_id FK
    text case_number
    date month
    text partner
    text lead_ref
    text invoice_ref
    text partner_item
    uuid coordination_by FK
    timestamptz coordination_at
    uuid finance_by FK
    timestamptz finance_at
    uuid warehouse_by FK
    timestamptz warehouse_at
    uuid reconciliation_by FK
    timestamptz reconciliation_at
    text exception
    timestamptz exception_resolved_at
    text evidence
    text notes
    uuid created_by FK
    integer record_version
    timestamptz created_at
    timestamptz updated_at
  }
  marketing_campaigns ||--o{ marketing_spend : "campaign_id"
  leads ||--o{ lead_attributions : "lead_id"
  marketing_campaigns ||--o{ lead_attributions : "campaign_id"
```

Tables from other areas shown without columns: `leads`.

| Table | Primary key | References |
|---|---|---|
| `marketing_campaigns` | id | `organization_id` → organizations<br>`created_by` → users |
| `marketing_spend` | id | `organization_id` → organizations<br>`campaign_id` → marketing_campaigns<br>`entered_by` → users<br>`verified_by` → users |
| `lead_attributions` | id | `organization_id` → organizations<br>`lead_id` → leads<br>`campaign_id` → marketing_campaigns<br>`verified_by` → users |
| `partner_cases` | id | `organization_id` → organizations<br>`coordination_by` → users<br>`finance_by` → users<br>`warehouse_by` → users<br>`reconciliation_by` → users<br>`created_by` → users |

## Platform infrastructure

```mermaid
erDiagram
  idempotency_keys {
    uuid id PK
    uuid organization_id
    uuid actor_id
    text operation
    text idempotency_key
    text request_hash
    uuid record_id
    timestamptz created_at
  }
  change_events {
    uuid id PK
    uuid organization_id
    text entity_type
    uuid record_id
    text change_type
    integer record_version
    timestamptz created_at
  }
  jobs {
    uuid id PK
    uuid organization_id
    uuid actor_id
    text job_type
    text status
    integer progress
    jsonb payload
    text error
    text idempotency_key
    integer attempts
    timestamptz lease_until
    timestamptz started_at
    timestamptz finished_at
    timestamptz created_at
    integer max_attempts
    integer fence_token
  }
  rate_buckets {
    text bucket PK
    integer hits
    timestamptz window_start
  }
```

| Table | Primary key | References |
|---|---|---|
| `idempotency_keys` | id | `actor_id` ⇢ users (logical) |
| `change_events` | id | — |
| `jobs` | id | `actor_id` ⇢ users (logical) |
| `rate_buckets` | bucket | — |

## Relational notation (all tables)

Primary key columns are **bold**. Foreign keys are written `column → table`; logical references are written `column ⇢ table`.

### Tenancy, users and access

- `organizations`(**id**, key, name, synthetic, created_at, reporting_timezone, active_user_limit)
- `users`(**id**, email, name, password_hash, active, must_change_password, password_expires_at)
- `organization_memberships`(**organization_id** → organizations, **user_id** → users)
- `roles`(**id**, code, label, organization_id → organizations)
- `user_roles`(**user_id** → users, **role_id** → roles)
- `permission_grants`(**id**, organization_id → organizations, role_id → roles, resource, action)
- `departments`(**id**, organization_id → organizations, key, name)
- `teams`(**id**, organization_id, name, created_at)
- `employees`(**id**, organization_id → organizations, user_id → users, department_id → departments, display_name, confidential, team_id → teams, manager_employee_id → employees)
- `brand_settings`(**organization_id** → organizations, product_name, attribution, logo_url, name_legally_cleared)
- `auth_sessions`(**id**, user_id → users, created_at, last_seen_at, expires_at, revoked_at)
- `saved_views`(**id**, organization_id → organizations, user_id → users, dataset_key, name, filters, column_keys, view_mode, updated_at)
- `dashboard_preferences`(**organization_id**, **user_id** ⇢ users, hidden, range_key, comparison_key)
- `audit_events`(**id**, actor_id → users, action, entity, entity_id, before, after, created_at, organization_id → organizations)

### Dynamic data model (column manager)

- `datasets`(**id**, key, name, organization_id → organizations, name_ar)
- `fields`(**id**, dataset_id → datasets, key, data_type, source_kind, label, description, sort_order, hidden, required, archived, label_ar, read_only, protected, default_text, validation, options, reference_dataset_key, archived_at)
- `field_permissions`(**id**, organization_id → organizations, field_id → fields, role_code, can_read, can_write)
- `field_revisions`(**id**, organization_id → organizations, field_id → fields, actor_id → users, action, before, after, created_at)
- `field_values`(**id**, organization_id → organizations, field_id → fields, record_id, value_text, value_long_text, value_integer, value_decimal, value_boolean, value_date, value_timestamp, value_options, record_version)
- `page_configs`(**id**, page_key, dataset_id → datasets, title, organization_id → organizations)
- `external_source_references`(**id**, organization_id → organizations, dataset_key, record_id, source_label, canonical_field_key, external_value)
- `import_field_mappings`(**id**, organization_id → organizations, dataset_id → datasets, canonical_field_key, source_header, source_column, source_workbook, source_sheet)

### Equation studio (formulas and calculations)

- `formulas`(**id**, dataset_id → datasets, key, name, description, output_field_key, status, published_version_id ⇢ formula_versions, organization_id → organizations, name_ar)
- `formula_versions`(**id**, formula_id → formulas, version, expression, original_formula, source_workbook, source_sheet, source_cell, status, created_at, approved_at, approved_by → users, approval_note)
- `formula_dependencies`(**id**, version_id → formula_versions, field_key)
- `formula_test_cases`(**id**, formula_id → formulas, description, inputs, expected_output)
- `formula_test_results`(**id**, test_case_id → formula_test_cases, formula_version_id → formula_versions, actual_output, difference, passed, created_at)
- `formula_events`(**id**, organization_id → organizations, formula_id → formulas, actor_id → users, action, detail, created_at)
- `calculation_snapshots`(**id**, invoice_id → sales_invoices, field_key, formula_version_id → formula_versions, result_numeric, result_text, calculated_at, input_snapshot)
- `current_calculations`(**invoice_id** → sales_invoices, **field_key**, formula_version_id → formula_versions, result_numeric, result_text, calculated_at, input_snapshot)
- `calculation_results`(**id**, organization_id → organizations, dataset_key, record_id, formula_id → formulas, formula_version_id → formula_versions, field_key, result_numeric, result_text, status, error_message, input_snapshot, calculated_at)
- `calculation_result_history`(**id**, organization_id → organizations, dataset_key, record_id, formula_id → formulas, formula_version_id → formula_versions, field_key, result_numeric, result_text, status, error_message, input_snapshot, calculated_at)
- `calculation_period_locks`(**id**, organization_id → organizations, dataset_key, period_start, period_end, note, locked_by → users, locked_at)

### Import and data exchange

- `import_batches`(**id**, department, file_name, actor_id → users, status, created_at, organization_id → organizations)
- `import_batch_rows`(**id**, batch_id → import_batches, source_row, payload, errors, duplicate_in_file, existing_count)
- `import_quarantine_rows`(**id**, organization_id → organizations, import_batch_id ⇢ import_batches, source_workbook, source_sheet, source_row, entity_hint, payload, reason, status, created_at, resolved_at)
- `exchange_profiles`(**id**, organization_id → organizations, dataset_key, name, source_label, file_format, header_row, worksheet, identity_fields, defaults, import_mode, version, created_by → users, created_at, updated_at)
- `exchange_profile_fields`(**id**, organization_id → organizations, profile_id → exchange_profiles, version, source_header, field_key, required)
- `exchange_profile_events`(**id**, organization_id → organizations, profile_id → exchange_profiles, version, actor_id → users, action, created_at)
- `exchange_jobs`(**id**, organization_id → organizations, dataset_key, profile_id → exchange_profiles, profile_version, actor_id → users, direction, file_name, file_token, source_label, import_mode, status, summary, errors, calculation_status, created_at, payload_deleted_at)
- `exchange_job_rows`(**id**, organization_id → organizations, job_id → exchange_jobs, source_row, payload, action, reason, match_count)

### CRM: customers, leads, pipeline, tasks

- `customers`(**id**, organization_id → organizations, kind, display_name, status, email, email_normalized, phone, phone_normalized, preferred_language, assigned_employee_id → employees, department_id → departments, acquisition_source, tags, communication_preferences, archived_at, created_by → users, created_at, updated_at, record_version)
- `contacts`(**id**, organization_id → organizations, customer_id → customers, name, job_title, email, email_normalized, phone, phone_normalized, is_primary, communication_preferences, archived_at, created_by → users, created_at, updated_at, record_version)
- `customer_external_refs`(**id**, organization_id → organizations, customer_id → customers, source_label, external_id, entity_type, provenance, created_at)
- `customer_activities`(**id**, organization_id → organizations, customer_id → customers, contact_id ⇢ contacts, kind, event_type, body, actor_id → users, created_at, updated_at, lead_id ⇢ leads, task_id ⇢ tasks, follow_up_id ⇢ follow_ups)
- `pipelines`(**id**, organization_id → organizations, key, name, name_ar, department_id → departments, archived_at, created_at)
- `pipeline_stages`(**id**, organization_id → organizations, pipeline_id → pipelines, key, name, name_ar, sort_order, kind, archived_at)
- `lead_counters`(**organization_id** → organizations, next_value)
- `leads`(**id**, organization_id → organizations, business_number, imported_lead_id, customer_id → customers, contact_id ⇢ contacts, department_id → departments, assigned_employee_id → employees, pipeline_id → pipelines, stage_id → pipeline_stages, title, description, source, status, priority, estimated_value, currency, expected_close, next_follow_up, lost_reason, tags, archived_at, created_by → users, created_at, updated_at, record_version)
- `lead_stage_events`(**id**, organization_id → organizations, lead_id → leads, from_stage_id ⇢ pipeline_stages, to_stage_id ⇢ pipeline_stages, reason, actor_id → users, created_at)
- `tasks`(**id**, organization_id → organizations, title, description, customer_id → customers, lead_id → leads, assigned_employee_id → employees, due_on, priority, status, completed_at, notes, archived_at, created_by → users, created_at, updated_at, record_version)
- `follow_ups`(**id**, organization_id → organizations, lead_id → leads, customer_id → customers, employee_id → employees, scheduled_on, method, outcome, body, next_on, completed_at, created_by → users, created_at)
- `document_references`(**id**, organization_id → organizations, customer_id → customers, lead_id → leads, invoice_id → sales_invoices, source_label, document_type, external_id, department_id ⇢ departments, reference_date, imported_value, provenance, created_by → users, created_at)

### Communications (WhatsApp inbox)

- `channels`(**id**, organization_id, key, name, name_ar, channel_type, department_id ⇢ departments, enabled, connection_state, capabilities, created_at)
- `conversation_statuses`(**id**, organization_id, key, name, name_ar, sort_order, kind, enabled)
- `communication_identities`(**id**, organization_id, channel_id → channels, customer_id → customers, contact_id ⇢ contacts, participant_key, display_label, match_status, source_note, created_at, updated_at)
- `identity_link_events`(**id**, organization_id, identity_id ⇢ communication_identities, from_customer_id ⇢ customers, to_customer_id ⇢ customers, actor_id ⇢ users, reason, created_at)
- `conversation_counters`(**organization_id**, next_value)
- `conversations`(**id**, organization_id, business_number, channel_id → channels, customer_id → customers, contact_id ⇢ contacts, identity_id ⇢ communication_identities, department_id ⇢ departments, assigned_employee_id ⇢ employees, subject, status, priority, tags, last_message_at, last_activity_at, resolved_at, archived_at, assignment_version, created_by ⇢ users, created_at, updated_at, handling_mode)
- `conversation_events`(**id**, organization_id, conversation_id ⇢ conversations, kind, from_value, to_value, from_employee_id ⇢ employees, to_employee_id ⇢ employees, actor_id ⇢ users, reason, created_at)
- `conversation_reads`(organization_id, **conversation_id** ⇢ conversations, **user_id** ⇢ users, last_read_at)
- `messages`(**id**, organization_id, conversation_id → conversations, direction, recording_state, external_delivery, external_ref, message_type, body, reply_to_id ⇢ messages, sender_label, provenance, created_by ⇢ users, created_at, actor_kind, actor_employee_id ⇢ employees, ownership_version_at_send, receipt_sequence)
- `message_attachments`(**id**, organization_id, message_id ⇢ messages, file_name, content_type, byte_size, storage_state, created_at)
- `internal_notes`(**id**, organization_id, customer_id ⇢ customers, lead_id ⇢ leads, conversation_id ⇢ conversations, ticket_id ⇢ tickets, body, actor_id ⇢ users, created_at)
- `notifications`(**id**, organization_id, user_id ⇢ users, kind, record_type, record_id, body, dedupe_key, read_at, created_at)
- `ai_dispatch_jobs`(**id**, organization_id, conversation_id ⇢ conversations, expected_ownership_version, status, suggestion_body, adapter_key, created_by ⇢ users, created_at, invalidated_at, dispatched_at)
- `whatsapp_order_requests`(**id**, organization_id → organizations, conversation_id → conversations, source_message_id → messages, latest_message_id → messages, closed_through_message_id → messages, customer_id → customers, status, department, customer_kind, requested_product, quantity, delivery_date, city, budget, budget_currency, summary, requirements, adapter_key, reviewed_department, reviewed_customer_kind, reviewed_product_reference, reviewed_by → users, closed_at, record_version, created_at, updated_at)

### Support tickets

- `ticket_counters`(**organization_id**, next_value)
- `ticket_categories`(**id**, organization_id, key, name, name_ar, sort_order, enabled)
- `ticket_statuses`(**id**, organization_id, key, name, name_ar, sort_order, kind, requires_summary, enabled)
- `ticket_priorities`(**id**, organization_id, key, name, name_ar, sort_order, enabled)
- `tickets`(**id**, organization_id, ticket_number, customer_id → customers, contact_id ⇢ contacts, conversation_id → conversations, lead_id → leads, category_id → ticket_categories, subject, description, source, department_id ⇢ departments, assigned_employee_id ⇢ employees, priority, status, due_on, resolved_at, closed_at, resolution_summary, reopen_reason, archived_at, assignment_version, created_by ⇢ users, created_at, updated_at, requirements_json, missing_fields_json, extraction_status, last_extraction_at)
- `ticket_conversation_links`(organization_id, **ticket_id** → tickets, **conversation_id** → conversations, created_at)
- `ticket_events`(**id**, organization_id, ticket_id ⇢ tickets, kind, from_value, to_value, from_employee_id ⇢ employees, to_employee_id ⇢ employees, actor_id ⇢ users, reason, created_at)
- `ticket_field_provenance`(**id**, organization_id, ticket_id → tickets, field_key, field_value, source_kind, confirmed_by_human, message_id ⇢ messages, extraction_job_id ⇢ ticket_extraction_jobs, created_at)
- `ticket_extraction_jobs`(**id**, organization_id, conversation_id → conversations, ticket_id ⇢ tickets, message_id ⇢ messages, external_message_ref, adapter_key, status, request_fingerprint, extracted_json, missing_fields_json, error_text, created_at, completed_at)

### Sales invoices, finance and payroll

- `sales_invoices`(**id**, department, invoice_number, lead_id ⇢ leads, order_date, subtotal, total_discount, delivery_customer_charge, amount, material_packaging_cost, ososs_provisional_net_profit, ososs_customer_id, actual_delivery_expense, other_direct_expenses, import_batch_id → import_batches, source_sheet, source_row, created_at, updated_at, organization_id → organizations, external_customer_id, source_system, customer_id → customers, crm_lead_id → leads, invoice_date, execution_date, financial_completion_on, review_state, period_assignment, reporting_period, record_version, disposition, disposition_reason, disposition_evidence, disposition_by → users, disposition_at, superseded_by_invoice_id → sales_invoices, source_fingerprint, source_imported_at)
- `chocolate_sales_lines`(**id**, organization_id → organizations, department, invoice_number, sales_invoice_id ⇢ sales_invoices, lead_reference, product_name, quantity, net_sales, salesperson, external_line_key, import_batch_id ⇢ import_batches, source_sheet, source_row, record_version, created_at, updated_at)
- `expected_invoices`(**id**, organization_id → organizations, department, expected_reference, lead_reference, salesperson, expected_amount, expected_on, manager_approval_reference, imported_match_count, source_system, source_sheet, source_row, record_version, created_at, updated_at)
- `reconciliation_cases`(**id**, organization_id → organizations, expected_invoice_id → expected_invoices, sales_invoice_id ⇢ sales_invoices, state, match_count, match_basis, expected_amount, imported_amount, notes, reviewer_id ⇢ users, record_version, resolved_at, created_at, updated_at)
- `finance_exceptions`(**id**, organization_id → organizations, invoice_id → sales_invoices, expected_invoice_id ⇢ expected_invoices, category, severity, source_rule, status, assigned_to, resolution_notes, detected_at, resolved_at, record_version)
- `finance_exception_events`(**id**, organization_id → organizations, exception_id → finance_exceptions, actor_id ⇢ users, action, note, created_at)
- `finance_approvals`(**id**, organization_id → organizations, subject_type, subject_id, action, state, notes, rejection_reason, reopen_reason, reviewer_id ⇢ users, record_version, formula_versions, input_snapshot, result_snapshot, reporting_period, supersedes_id ⇢ finance_approvals, idempotency_key, created_at)
- `invoice_duplicate_groups`(**id**, organization_id → organizations, department, invoice_number, status, member_count, effective_count, note, resolved_by → users, resolved_at, record_version, detected_at, updated_at)
- `invoice_duplicate_events`(**id**, organization_id → organizations, group_id → invoice_duplicate_groups, invoice_id → sales_invoices, actor_id → users, action, reason, evidence, before, after, created_at)
- `owner_payroll_rows`(**id**, organization_id → organizations, employee_id → employees, period_month, department, employee_name, role_label, salary_payable, approved_additions, approved_deductions, sales_variable_pay, backend_bonus, final_payroll, month_locked, incentive_verified, owner_approval, payroll_status, transfer_date, transfer_reference, notes, source_workbook, source_sheet, source_row, import_batch_id ⇢ import_batches, validation_status, record_version, created_at, updated_at)
- `owner_month_end_rows`(**id**, organization_id → organizations, period_month, department, target_egp, verified_revenue_egp, achievement_pct, commissionable_gp_egp, kpi_score_pct, kpi_reward_egp, sales_commission_egp, total_variable_pay_egp, post_incentive_net_profit_egp, post_incentive_margin_pct, owner_approved_source, control_status, month_locked, source_workbook, source_sheet, source_row, import_batch_id ⇢ import_batches, value_provenance, record_version, created_at, updated_at)

### Sales operations

- `external_order_refs`(**id**, organization_id, source_system, external_order_id, customer_id ⇢ customers, lead_id ⇢ leads, department, order_date, authorized_value, order_status, execution_status, invoice_reference, source_version, authoritative, last_synced_at, created_by ⇢ users, record_version, created_at, updated_at)
- `operational_evidence`(**id**, organization_id, department, employee_id ⇢ employees, customer_id ⇢ customers, lead_id ⇢ leads, external_order_ref_id ⇢ external_order_refs, evidence_type, occurred_at, notes, reviewer_id ⇢ users, review_outcome, record_version, created_by ⇢ users, created_at)
- `operational_handovers`(**id**, organization_id, department, lead_id ⇢ leads, external_order_ref_id ⇢ external_order_refs, handover_status, evidence_note, completed_at, actor_id ⇢ users, record_version, created_at, updated_at)
- `sales_targets`(**id**, organization_id, scope, employee_id ⇢ employees, department, period_label, target_type, target_value, version, status, record_version, created_by ⇢ users, created_at)
- `integration_outbox`(**id**, organization_id, event_type, source_application, entity_type, entity_id, entity_version, correlation_id, dedup_key, payload, created_at)

### KPIs and operations control

- `kpi_sets`(**id**, organization_id → organizations, code, name, role_code, department, version, status, source_ref, notes, created_by → users, submitted_by → users, submitted_at, approved_by → users, approved_at, activated_at, retired_at, record_version, created_at)
- `kpi_items`(**id**, organization_id → organizations, set_id → kpi_sets, key, label, weight, metric_key, target_value, target_unit, source_ref, sort_order)
- `kpi_events`(**id**, organization_id → organizations, set_id → kpi_sets, actor_id → users, from_status, to_status, note, created_at)
- `kpi_snapshots`(**id**, organization_id → organizations, set_id → kpi_sets, set_version, set_status, subject_type, employee_id → employees, department, period_label, score, coverage, details, status, recorded_by → users, recorded_at, reviewed_by → users, reviewed_at, review_note)
- `operational_incidents`(**id**, organization_id → organizations, incident_number, incident_date, lead_ref, department, responsible_employee_id → employees, incident_type, severity, preventable, substantiated, client_complaint, financial_impact, manager_verified, verified_by → users, verified_at, notes, created_by → users, record_version, created_at, updated_at)
- `event_date_changes`(**id**, organization_id → organizations, change_number, lead_ref, department, request_date, current_event_date, requested_date, client_evidence, approved, approved_by → users, approved_at, calendar_updated, final_date, notes, created_by → users, record_version, created_at, updated_at)

### Marketing and partners

- `marketing_campaigns`(**id**, organization_id → organizations, code, name, channel, paid, department, start_date, end_date, budget, status, created_by → users, record_version, created_at, updated_at)
- `marketing_spend`(**id**, organization_id → organizations, campaign_id → marketing_campaigns, month, amount, evidence, entered_by → users, finance_verified, verified_by → users, verified_at, record_version, created_at, updated_at)
- `lead_attributions`(**id**, organization_id → organizations, lead_id → leads, campaign_id → marketing_campaigns, source, channel, paid, evidence, verified_by → users, verified_at, record_version)
- `partner_cases`(**id**, organization_id → organizations, case_number, month, partner, lead_ref, invoice_ref, partner_item, coordination_by → users, coordination_at, finance_by → users, finance_at, warehouse_by → users, warehouse_at, reconciliation_by → users, reconciliation_at, exception, exception_resolved_at, evidence, notes, created_by → users, record_version, created_at, updated_at)

### Platform infrastructure

- `idempotency_keys`(**id**, organization_id, actor_id ⇢ users, operation, idempotency_key, request_hash, record_id, created_at)
- `change_events`(**id**, organization_id, entity_type, record_id, change_type, record_version, created_at)
- `jobs`(**id**, organization_id, actor_id ⇢ users, job_type, status, progress, payload, error, idempotency_key, attempts, lease_until, started_at, finished_at, created_at, max_attempts, fence_token)
- `rate_buckets`(**bucket**, hits, window_start)

