import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  foreignKey,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  active: boolean("active").notNull().default(true),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  passwordExpiresAt: timestamp("password_expires_at", { withTimezone: true }),
});

export const authSessions = pgTable("auth_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  ip: text("ip").notNull().default(""),
  userAgent: text("user_agent").notNull().default(""),
});

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
  label: text("label").notNull().default(""),
  organizationId: uuid("organization_id"),
});

export const userRoles = pgTable(
  "user_roles",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id),
  },
  (table) => [primaryKey({ columns: [table.userId, table.roleId] })],
);

export const organizations = pgTable("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  synthetic: boolean("synthetic").notNull().default(true),
  reportingTimezone: text("reporting_timezone").notNull().default("UTC"),
  activeUserLimit: integer("active_user_limit").notNull().default(15),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const organizationMemberships = pgTable(
  "organization_memberships",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.userId] })],
);

export const departments = pgTable(
  "departments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    key: text("key").notNull(),
    name: text("name").notNull(),
  },
  (table) => [uniqueIndex("departments_org_key").on(table.organizationId, table.key)],
);

export const employees = pgTable("employees", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id),
  userId: uuid("user_id").references(() => users.id),
  departmentId: uuid("department_id").references(() => departments.id),
  displayName: text("display_name").notNull(),
  confidential: boolean("confidential").notNull().default(false),
  teamId: uuid("team_id"),
  managerEmployeeId: uuid("manager_employee_id"),
});

const tenantColumn = () => uuid("organization_id").notNull().default(sql`app_current_org()`);

export const teams = pgTable("teams", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const idempotencyKeys = pgTable("idempotency_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  actorId: uuid("actor_id").notNull(),
  operation: text("operation").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  requestHash: text("request_hash").notNull(),
  recordId: uuid("record_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  actorId: uuid("actor_id").notNull(),
  jobType: text("job_type").notNull(),
  status: text("status").notNull().default("queued"),
  progress: integer("progress"),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  error: text("error").notNull().default(""),
  idempotencyKey: text("idempotency_key").notNull().default(""),
  attempts: integer("attempts").notNull().default(0),
  maxAttempts: integer("max_attempts").notNull().default(5),
  fenceToken: integer("fence_token").notNull().default(0),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dashboardPreferences = pgTable("dashboard_preferences", {
  organizationId: tenantColumn(),
  userId: uuid("user_id").notNull(),
  hidden: jsonb("hidden").$type<string[]>().notNull().default([]),
  rangeKey: text("range_key").notNull().default("last_30_days"),
  comparisonKey: text("comparison_key").notNull().default("previous"),
});

export const rateBuckets = pgTable("rate_buckets", {
  bucket: text("bucket").primaryKey(),
  hits: integer("hits").notNull().default(0),
  windowStart: timestamp("window_start", { withTimezone: true }).notNull().defaultNow(),
});

export const changeEvents = pgTable("change_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  entityType: text("entity_type").notNull(),
  recordId: uuid("record_id").notNull(),
  changeType: text("change_type").notNull(),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const permissionGrants = pgTable("permission_grants", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").references(() => organizations.id),
  roleId: uuid("role_id")
    .notNull()
    .references(() => roles.id),
  resource: text("resource").notNull(),
  action: text("action").notNull(),
});

export const brandSettings = pgTable("brand_settings", {
  organizationId: uuid("organization_id")
    .primaryKey()
    .references(() => organizations.id),
  productName: text("product_name").notNull().default("PLU"),
  attribution: text("attribution").notNull().default("Powered by Scortech"),
  logoUrl: text("logo_url"),
  nameLegallyCleared: boolean("name_legally_cleared").notNull().default(false),
  primaryColor: text("primary_color"),
  accentColor: text("accent_color"),
  logoFile: uuid("logo_file"),
  logoContentType: text("logo_content_type"),
});

export const externalSourceReferences = pgTable(
  "external_source_references",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    datasetKey: text("dataset_key").notNull(),
    recordId: uuid("record_id").notNull(),
    sourceLabel: text("source_label").notNull(),
    canonicalFieldKey: text("canonical_field_key").notNull(),
    externalValue: text("external_value"),
  },
  (table) => [index("external_source_references_record").on(table.organizationId, table.datasetKey, table.recordId)],
);

export type FieldValidation = {
  min?: string;
  max?: string;
  maxLength?: number;
  pattern?: string;
};

export const datasets = pgTable(
  "datasets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    key: text("key").notNull(),
    name: text("name").notNull(),
    nameAr: text("name_ar").notNull().default(""),
  },
  (table) => [uniqueIndex("datasets_org_key").on(table.organizationId, table.key)],
);

export const fields = pgTable(
  "fields",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id),
    key: text("key").notNull(),
    dataType: text("data_type").notNull(),
    sourceKind: text("source_kind").notNull(),
    label: text("label").notNull(),
    labelAr: text("label_ar").notNull().default(""),
    description: text("description").notNull().default(""),
    sortOrder: integer("sort_order").notNull(),
    hidden: boolean("hidden").notNull().default(false),
    required: boolean("required").notNull().default(false),
    archived: boolean("archived").notNull().default(false),
    readOnly: boolean("read_only").notNull().default(false),
    protected: boolean("protected").notNull().default(false),
    defaultText: text("default_text"),
    validation: jsonb("validation").$type<FieldValidation>().notNull().default({}),
    options: jsonb("options").$type<string[]>().notNull().default([]),
    referenceDatasetKey: text("reference_dataset_key"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("fields_dataset_key").on(table.datasetId, table.key)],
);

export const importFieldMappings = pgTable("import_field_mappings", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id")
    .notNull()
    .references(() => organizations.id),
  datasetId: uuid("dataset_id")
    .notNull()
    .references(() => datasets.id),
  canonicalFieldKey: text("canonical_field_key").notNull(),
  sourceHeader: text("source_header").notNull(),
  sourceColumn: text("source_column").notNull(),
  sourceWorkbook: text("source_workbook").notNull(),
  sourceSheet: text("source_sheet").notNull(),
});

export const formulas = pgTable(
  "formulas",
  {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  datasetId: uuid("dataset_id")
    .notNull()
    .references(() => datasets.id),
  key: text("key").notNull(),
    name: text("name").notNull(),
    nameAr: text("name_ar").notNull().default(""),
    description: text("description").notNull().default(""),
  outputFieldKey: text("output_field_key").notNull(),
  status: text("status").notNull().default("draft"),
  publishedVersionId: uuid("published_version_id"),
  },
  (table) => [uniqueIndex("formulas_org_key").on(table.organizationId, table.key)],
);

export const formulaVersions = pgTable(
  "formula_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    formulaId: uuid("formula_id")
      .notNull()
      .references(() => formulas.id),
    version: integer("version").notNull(),
    expression: text("expression").notNull(),
    originalFormula: text("original_formula").notNull(),
    sourceWorkbook: text("source_workbook").notNull(),
    sourceSheet: text("source_sheet").notNull(),
    sourceCell: text("source_cell").notNull(),
    status: text("status").notNull().default("draft"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    approvedBy: uuid("approved_by").references(() => users.id),
    approvalNote: text("approval_note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("formula_version_unique").on(table.formulaId, table.version)],
);

export const formulaDependencies = pgTable("formula_dependencies", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id")
    .notNull()
    .references(() => formulaVersions.id),
  fieldKey: text("field_key").notNull(),
});

export const formulaTestCases = pgTable("formula_test_cases", {
  id: uuid("id").primaryKey().defaultRandom(),
  formulaId: uuid("formula_id")
    .notNull()
    .references(() => formulas.id),
  description: text("description").notNull(),
  inputs: jsonb("inputs").notNull(),
  expectedOutput: text("expected_output").notNull(),
});

export const formulaTestResults = pgTable("formula_test_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  testCaseId: uuid("test_case_id")
    .notNull()
    .references(() => formulaTestCases.id),
  formulaVersionId: uuid("formula_version_id")
    .notNull()
    .references(() => formulaVersions.id),
  actualOutput: text("actual_output"),
  difference: text("difference"),
  passed: boolean("passed").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const pageConfigs = pgTable(
  "page_configs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    pageKey: text("page_key").notNull(),
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id),
    title: text("title").notNull(),
  },
  (table) => [uniqueIndex("page_configs_org_key").on(table.organizationId, table.pageKey)],
);

export const importBatches = pgTable("import_batches", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  department: text("department").notNull(),
  fileName: text("file_name").notNull(),
  actorId: uuid("actor_id")
    .notNull()
    .references(() => users.id),
  status: text("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const importBatchRows = pgTable("import_batch_rows", {
  id: uuid("id").primaryKey().defaultRandom(),
  batchId: uuid("batch_id")
    .notNull()
    .references(() => importBatches.id),
  sourceRow: integer("source_row").notNull(),
  payload: jsonb("payload").notNull(),
  errors: jsonb("errors").notNull(),
  duplicateInFile: boolean("duplicate_in_file").notNull().default(false),
  existingCount: integer("existing_count").notNull().default(0),
});

export const salesInvoices = pgTable("sales_invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  department: text("department").notNull(),
  invoiceNumber: text("invoice_number").notNull(),
  leadId: text("lead_id"),
  orderDate: text("order_date"),
  subtotal: numeric("subtotal", { precision: 18, scale: 4 }),
  totalDiscount: numeric("total_discount", { precision: 18, scale: 4 }),
  deliveryCustomerCharge: numeric("delivery_customer_charge", { precision: 18, scale: 4 }),
  amount: numeric("amount", { precision: 18, scale: 4 }),
  materialPackagingCost: numeric("material_packaging_cost", { precision: 18, scale: 4 }),
  osossProvisionalNetProfit: numeric("ososs_provisional_net_profit", { precision: 18, scale: 4 }),
  osossCustomerId: text("ososs_customer_id"),
  externalCustomerId: text("external_customer_id"),
  importedProvisionalNet: numeric("imported_provisional_net", { precision: 18, scale: 4 }),
  actualDeliveryExpense: numeric("actual_delivery_expense", { precision: 18, scale: 4 }),
  otherDirectExpenses: numeric("other_direct_expenses", { precision: 18, scale: 4 }),
  importBatchId: uuid("import_batch_id").references(() => importBatches.id),
  sourceSheet: text("source_sheet").notNull(),
  sourceRow: integer("source_row"),
  sourceSystem: text("source_system").notNull().default(""),
  customerId: uuid("customer_id"),
  crmLeadId: uuid("crm_lead_id"),
  invoiceDate: text("invoice_date"),
  executionDate: text("execution_date"),
  financialCompletionOn: date("financial_completion_on"),
  reviewState: text("review_state").notNull().default("awaiting_finance_review"),
  periodAssignment: text("period_assignment").notNull().default("pending_approval"),
  reportingPeriod: text("reporting_period"),
  /** Duplicate resolution: active (default), valid, superseded or void. Void and superseded copies never enter verified totals. */
  disposition: text("disposition").notNull().default("active"),
  dispositionReason: text("disposition_reason").notNull().default(""),
  dispositionEvidence: text("disposition_evidence").notNull().default(""),
  dispositionBy: uuid("disposition_by").references(() => users.id),
  dispositionAt: timestamp("disposition_at", { withTimezone: true }),
  supersededByInvoiceId: uuid("superseded_by_invoice_id"),
  /** Hash of the imported source columns; import matching uses it instead of the sheet row. */
  sourceFingerprint: text("source_fingerprint"),
  sourceImportedAt: timestamp("source_imported_at", { withTimezone: true }),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("sales_invoices_department_invoice").on(table.department, table.invoiceNumber),
  index("sales_invoices_org_department_invoice").on(table.organizationId, table.department, table.invoiceNumber),
  index("sales_invoices_org_lead_ref").on(table.organizationId, table.leadId),
  index("sales_invoices_org_customer").on(table.organizationId, table.customerId),
  index("sales_invoices_org_review").on(table.organizationId, table.reviewState),
  index("sales_invoices_org_batch").on(table.organizationId, table.importBatchId),
]);

export const currentCalculations = pgTable(
  "current_calculations",
  {
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => salesInvoices.id),
    fieldKey: text("field_key").notNull(),
    formulaVersionId: uuid("formula_version_id")
      .notNull()
      .references(() => formulaVersions.id),
    resultNumeric: numeric("result_numeric", { precision: 18, scale: 4 }),
    resultText: text("result_text"),
    inputSnapshot: jsonb("input_snapshot"),
    calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.invoiceId, table.fieldKey] })],
);

export const calculationSnapshots = pgTable("calculation_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => salesInvoices.id),
  fieldKey: text("field_key").notNull(),
  formulaVersionId: uuid("formula_version_id")
    .notNull()
    .references(() => formulaVersions.id),
  resultNumeric: numeric("result_numeric", { precision: 18, scale: 4 }),
  resultText: text("result_text"),
  inputSnapshot: jsonb("input_snapshot"),
  calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const fieldPermissions = pgTable(
  "field_permissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    fieldId: uuid("field_id")
      .notNull()
      .references(() => fields.id, { onDelete: "cascade" }),
    roleCode: text("role_code").notNull(),
    canRead: boolean("can_read").notNull().default(false),
    canWrite: boolean("can_write").notNull().default(false),
  },
  (table) => [uniqueIndex("field_permissions_field_role").on(table.fieldId, table.roleCode)],
);

export const fieldRevisions = pgTable("field_revisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  fieldId: uuid("field_id")
    .notNull()
    .references(() => fields.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id").references(() => users.id),
  action: text("action").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const fieldValues = pgTable(
  "field_values",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    fieldId: uuid("field_id")
      .notNull()
      .references(() => fields.id, { onDelete: "cascade" }),
    recordId: uuid("record_id").notNull(),
    valueText: text("value_text"),
    valueLongText: text("value_long_text"),
    valueInteger: integer("value_integer"),
    valueDecimal: numeric("value_decimal", { precision: 18, scale: 4 }),
    valueBoolean: boolean("value_boolean"),
    valueDate: date("value_date"),
    valueTimestamp: timestamp("value_timestamp", { withTimezone: true }),
    valueOptions: jsonb("value_options").$type<string[]>(),
    recordVersion: integer("record_version").notNull().default(1),
  },
  (table) => [uniqueIndex("field_values_field_record").on(table.fieldId, table.recordId)],
);

export const calculationPeriodLocks = pgTable("calculation_period_locks", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  datasetKey: text("dataset_key").notNull(),
  periodStart: date("period_start").notNull(),
  periodEnd: date("period_end").notNull(),
  note: text("note").notNull().default(""),
  lockedBy: uuid("locked_by").references(() => users.id),
  lockedAt: timestamp("locked_at", { withTimezone: true }).notNull().defaultNow(),
});

export const calculationResults = pgTable(
  "calculation_results",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    datasetKey: text("dataset_key").notNull(),
    recordId: uuid("record_id").notNull(),
    formulaId: uuid("formula_id")
      .notNull()
      .references(() => formulas.id),
    formulaVersionId: uuid("formula_version_id")
      .notNull()
      .references(() => formulaVersions.id),
    fieldKey: text("field_key").notNull(),
    resultNumeric: numeric("result_numeric", { precision: 18, scale: 4 }),
    resultText: text("result_text"),
    status: text("status").notNull(),
    errorMessage: text("error_message"),
    inputSnapshot: jsonb("input_snapshot"),
    calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("calculation_results_record_field").on(table.organizationId, table.datasetKey, table.recordId, table.fieldKey)],
);

export const calculationResultHistory = pgTable("calculation_result_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  datasetKey: text("dataset_key").notNull(),
  recordId: uuid("record_id").notNull(),
  formulaId: uuid("formula_id")
    .notNull()
    .references(() => formulas.id),
  formulaVersionId: uuid("formula_version_id")
    .notNull()
    .references(() => formulaVersions.id),
  fieldKey: text("field_key").notNull(),
  resultNumeric: numeric("result_numeric", { precision: 18, scale: 4 }),
  resultText: text("result_text"),
  status: text("status").notNull(),
  errorMessage: text("error_message"),
  inputSnapshot: jsonb("input_snapshot"),
  calculatedAt: timestamp("calculated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const formulaEvents = pgTable("formula_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  formulaId: uuid("formula_id").references(() => formulas.id),
  actorId: uuid("actor_id").references(() => users.id),
  action: text("action").notNull(),
  detail: jsonb("detail"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const exchangeProfiles = pgTable(
  "exchange_profiles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    datasetKey: text("dataset_key").notNull(),
    name: text("name").notNull(),
    sourceLabel: text("source_label").notNull().default(""),
    fileFormat: text("file_format").notNull(),
    headerRow: integer("header_row").notNull().default(1),
    worksheet: text("worksheet").notNull().default(""),
    identityFields: jsonb("identity_fields").$type<string[]>().notNull().default(["department", "invoice_number"]),
    defaults: jsonb("defaults").$type<Record<string, string>>().notNull().default({}),
    importMode: text("import_mode").notNull().default("upsert"),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("exchange_profiles_org_name").on(table.organizationId, table.name)],
);

export const exchangeProfileFields = pgTable("exchange_profile_fields", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => exchangeProfiles.id),
  version: integer("version").notNull(),
  sourceHeader: text("source_header").notNull(),
  fieldKey: text("field_key").notNull(),
  required: boolean("required").notNull().default(false),
});

export const exchangeProfileEvents = pgTable("exchange_profile_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  profileId: uuid("profile_id")
    .notNull()
    .references(() => exchangeProfiles.id),
  version: integer("version").notNull(),
  actorId: uuid("actor_id").references(() => users.id),
  action: text("action").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const exchangeJobs = pgTable("exchange_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  datasetKey: text("dataset_key").notNull(),
  profileId: uuid("profile_id").references(() => exchangeProfiles.id),
  profileVersion: integer("profile_version"),
  actorId: uuid("actor_id").references(() => users.id),
  direction: text("direction").notNull(),
  fileName: text("file_name").notNull().default(""),
  fileToken: text("file_token").notNull().default(""),
  sourceLabel: text("source_label").notNull().default(""),
  importMode: text("import_mode").notNull().default(""),
  status: text("status").notNull(),
  summary: jsonb("summary").$type<Record<string, number>>().notNull().default({}),
  errors: jsonb("errors").$type<{ row: number; reason: string }[]>().notNull().default([]),
  calculationStatus: text("calculation_status").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  payloadDeletedAt: timestamp("payload_deleted_at", { withTimezone: true }),
});

export const exchangeJobRows = pgTable("exchange_job_rows", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  jobId: uuid("job_id")
    .notNull()
    .references(() => exchangeJobs.id),
  sourceRow: integer("source_row").notNull(),
  payload: jsonb("payload").$type<Record<string, string | null>>().notNull(),
  action: text("action").notNull(),
  reason: text("reason").notNull().default(""),
  matchCount: integer("match_count").notNull().default(0),
});

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    kind: text("kind").notNull().default("individual"),
    displayName: text("display_name").notNull(),
    status: text("status").notNull().default("active"),
    email: text("email"),
    emailNormalized: text("email_normalized"),
    phone: text("phone"),
    phoneNormalized: text("phone_normalized"),
    preferredLanguage: text("preferred_language").notNull().default(""),
    assignedEmployeeId: uuid("assigned_employee_id").references(() => employees.id),
    departmentId: uuid("department_id").references(() => departments.id),
    acquisitionSource: text("acquisition_source").notNull().default(""),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    communicationPreferences: jsonb("communication_preferences").$type<Record<string, boolean>>().notNull().default({}),
    preferredCurrency: text("preferred_currency").notNull().default(""),
    mergedIntoId: uuid("merged_into_id"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    recordVersion: integer("record_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("customers_id_org").on(table.id, table.organizationId),
    index("customers_org_name").on(table.organizationId, table.displayName),
    index("customers_org_email").on(table.organizationId, table.emailNormalized),
    index("customers_org_phone").on(table.organizationId, table.phoneNormalized),
  ],
);

export const contacts = pgTable(
  "contacts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    name: text("name").notNull(),
    jobTitle: text("job_title").notNull().default(""),
    email: text("email"),
    emailNormalized: text("email_normalized"),
    phone: text("phone"),
    phoneNormalized: text("phone_normalized"),
    isPrimary: boolean("is_primary").notNull().default(false),
    communicationPreferences: jsonb("communication_preferences").$type<Record<string, boolean>>().notNull().default({}),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    recordVersion: integer("record_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("contacts_id_org").on(table.id, table.organizationId),
    index("contacts_org_customer").on(table.organizationId, table.customerId),
  ],
);

export const customerExternalRefs = pgTable(
  "customer_external_refs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    sourceLabel: text("source_label").notNull(),
    externalId: text("external_id").notNull(),
    entityType: text("entity_type").notNull().default("customer"),
    provenance: text("provenance").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("customer_external_refs_source").on(table.organizationId, table.sourceLabel, table.entityType, table.externalId)],
);

export const customerActivities = pgTable(
  "customer_activities",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id),
    contactId: uuid("contact_id"),
    leadId: uuid("lead_id"),
    taskId: uuid("task_id"),
    followUpId: uuid("follow_up_id"),
    kind: text("kind").notNull(),
    eventType: text("event_type").notNull(),
    body: text("body").notNull().default(""),
    actorId: uuid("actor_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("customer_activities_customer").on(table.organizationId, table.customerId, table.createdAt)],
);

export const pipelines = pgTable(
  "pipelines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    key: text("key").notNull(),
    name: text("name").notNull(),
    nameAr: text("name_ar").notNull().default(""),
    departmentId: uuid("department_id").references(() => departments.id),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("pipelines_org_key").on(table.organizationId, table.key),
    uniqueIndex("pipelines_id_org").on(table.id, table.organizationId),
  ],
);

export const pipelineStages = pgTable(
  "pipeline_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    pipelineId: uuid("pipeline_id").notNull().references(() => pipelines.id),
    key: text("key").notNull(),
    name: text("name").notNull(),
    nameAr: text("name_ar").notNull().default(""),
    sortOrder: integer("sort_order").notNull().default(0),
    kind: text("kind").notNull().default("open"),
    probability: numeric("probability", { precision: 5, scale: 2 }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (table) => [
    uniqueIndex("pipeline_stages_pipeline_key").on(table.pipelineId, table.key),
    uniqueIndex("pipeline_stages_id_org").on(table.id, table.organizationId),
    index("pipeline_stages_org").on(table.organizationId, table.pipelineId, table.sortOrder),
  ],
);

export const leads = pgTable(
  "leads",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    businessNumber: text("business_number").notNull(),
    importedLeadId: text("imported_lead_id"),
    customerId: uuid("customer_id").notNull(),
    contactId: uuid("contact_id"),
    departmentId: uuid("department_id").references(() => departments.id),
    assignedEmployeeId: uuid("assigned_employee_id").references(() => employees.id),
    pipelineId: uuid("pipeline_id").notNull(),
    stageId: uuid("stage_id").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    source: text("source").notNull().default(""),
    status: text("status").notNull().default("open"),
    priority: text("priority").notNull().default("normal"),
    estimatedValue: numeric("estimated_value", { precision: 18, scale: 4 }),
    currency: text("currency").notNull().default(""),
    expectedClose: date("expected_close"),
    nextFollowUp: date("next_follow_up"),
    lostReason: text("lost_reason").notNull().default(""),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    probability: numeric("probability", { precision: 5, scale: 2 }),
    qualifiedAt: timestamp("qualified_at", { withTimezone: true }),
    qualifiedBy: uuid("qualified_by").references(() => users.id),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    recordVersion: integer("record_version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("leads_org_business").on(table.organizationId, table.businessNumber),
    uniqueIndex("leads_id_org").on(table.id, table.organizationId),
    index("leads_org_stage").on(table.organizationId, table.stageId),
    index("leads_org_assigned").on(table.organizationId, table.assignedEmployeeId),
    index("leads_org_department").on(table.organizationId, table.departmentId),
    index("leads_org_customer").on(table.organizationId, table.customerId),
    index("leads_org_status").on(table.organizationId, table.status),
    index("leads_imported").on(table.organizationId, table.importedLeadId),
    foreignKey({ columns: [table.customerId, table.organizationId], foreignColumns: [customers.id, customers.organizationId], name: "leads_customer_org_fk" }),
    foreignKey({ columns: [table.pipelineId, table.organizationId], foreignColumns: [pipelines.id, pipelines.organizationId], name: "leads_pipeline_org_fk" }),
    foreignKey({ columns: [table.stageId, table.organizationId], foreignColumns: [pipelineStages.id, pipelineStages.organizationId], name: "leads_stage_org_fk" }),
  ],
);

export const leadStageEvents = pgTable(
  "lead_stage_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    leadId: uuid("lead_id").notNull().references(() => leads.id),
    fromStageId: uuid("from_stage_id").references(() => pipelineStages.id),
    toStageId: uuid("to_stage_id").notNull().references(() => pipelineStages.id),
    reason: text("reason").notNull().default(""),
    actorId: uuid("actor_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("lead_stage_events_lead").on(table.organizationId, table.leadId, table.createdAt)],
);

export const tasks = pgTable(
  "tasks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    customerId: uuid("customer_id"),
    leadId: uuid("lead_id"),
    assignedEmployeeId: uuid("assigned_employee_id").references(() => employees.id),
    dueOn: date("due_on"),
    priority: text("priority").notNull().default("normal"),
    status: text("status").notNull().default("open"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    parentTaskId: uuid("parent_task_id"),
    automationId: uuid("automation_id"),
    notes: text("notes").notNull().default(""),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    recordVersion: integer("record_version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("tasks_org_assigned").on(table.organizationId, table.assignedEmployeeId, table.dueOn),
    index("tasks_org_customer").on(table.organizationId, table.customerId),
    index("tasks_org_lead").on(table.organizationId, table.leadId),
    index("tasks_org_status").on(table.organizationId, table.status, table.dueOn),
    foreignKey({ columns: [table.customerId, table.organizationId], foreignColumns: [customers.id, customers.organizationId], name: "tasks_customer_org_fk" }),
    foreignKey({ columns: [table.leadId, table.organizationId], foreignColumns: [leads.id, leads.organizationId], name: "tasks_lead_org_fk" }),
  ],
);

export const followUps = pgTable(
  "follow_ups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    leadId: uuid("lead_id"),
    customerId: uuid("customer_id"),
    employeeId: uuid("employee_id").references(() => employees.id),
    scheduledOn: date("scheduled_on").notNull(),
    method: text("method").notNull().default(""),
    outcome: text("outcome").notNull().default(""),
    body: text("body").notNull().default(""),
    nextOn: date("next_on"),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("follow_ups_org_lead").on(table.organizationId, table.leadId, table.createdAt),
    index("follow_ups_org_customer").on(table.organizationId, table.customerId),
    index("follow_ups_org_schedule").on(table.organizationId, table.scheduledOn),
    foreignKey({ columns: [table.customerId, table.organizationId], foreignColumns: [customers.id, customers.organizationId], name: "follow_ups_customer_org_fk" }),
    foreignKey({ columns: [table.leadId, table.organizationId], foreignColumns: [leads.id, leads.organizationId], name: "follow_ups_lead_org_fk" }),
  ],
);

export const documentReferences = pgTable(
  "document_references",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    customerId: uuid("customer_id"),
    leadId: uuid("lead_id"),
    invoiceId: uuid("invoice_id"),
    sourceLabel: text("source_label").notNull(),
    documentType: text("document_type").notNull(),
    externalId: text("external_id").notNull(),
    departmentId: uuid("department_id").references(() => departments.id),
    referenceDate: date("reference_date"),
    importedValue: numeric("imported_value", { precision: 18, scale: 4 }),
    provenance: text("provenance").notNull().default(""),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("document_references_source").on(table.organizationId, table.sourceLabel, table.documentType, table.externalId),
    index("document_references_customer").on(table.organizationId, table.customerId),
    index("document_references_lead").on(table.organizationId, table.leadId),
    foreignKey({ columns: [table.customerId, table.organizationId], foreignColumns: [customers.id, customers.organizationId], name: "document_references_customer_org_fk" }),
    foreignKey({ columns: [table.leadId, table.organizationId], foreignColumns: [leads.id, leads.organizationId], name: "document_references_lead_org_fk" }),
  ],
);

export const savedViews = pgTable(
  "saved_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    userId: uuid("user_id").notNull().references(() => users.id),
    datasetKey: text("dataset_key").notNull(),
    name: text("name").notNull(),
    filters: jsonb("filters").$type<Record<string, string>>().notNull().default({}),
    columnKeys: jsonb("column_keys").$type<string[]>().notNull().default([]),
    viewMode: text("view_mode").notNull().default("list"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("saved_views_user").on(table.organizationId, table.userId, table.datasetKey, table.name)],
);

export const leadCounters = pgTable("lead_counters", {
  organizationId: uuid("organization_id").primaryKey().references(() => organizations.id),
  nextValue: integer("next_value").notNull().default(1),
});

export const channels = pgTable("channels", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull().default(""),
  channelType: text("channel_type").notNull(),
  departmentId: uuid("department_id"),
  enabled: boolean("enabled").notNull().default(false),
  connectionState: text("connection_state").notNull().default("disconnected"),
  capabilities: jsonb("capabilities").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const conversationStatuses = pgTable("conversation_statuses", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  kind: text("kind").notNull().default("open"),
  enabled: boolean("enabled").notNull().default(true),
});

export const communicationIdentities = pgTable("communication_identities", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  channelId: uuid("channel_id").notNull(),
  customerId: uuid("customer_id"),
  contactId: uuid("contact_id"),
  participantKey: text("participant_key").notNull().default(""),
  displayLabel: text("display_label").notNull().default(""),
  matchStatus: text("match_status").notNull().default("unresolved"),
  sourceNote: text("source_note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const identityLinkEvents = pgTable("identity_link_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  identityId: uuid("identity_id").notNull(),
  fromCustomerId: uuid("from_customer_id"),
  toCustomerId: uuid("to_customer_id"),
  actorId: uuid("actor_id"),
  reason: text("reason").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const conversationCounters = pgTable("conversation_counters", {
  organizationId: uuid("organization_id").primaryKey(),
  nextValue: integer("next_value").notNull().default(1),
});

export const conversations = pgTable("conversations", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  businessNumber: text("business_number").notNull(),
  channelId: uuid("channel_id").notNull(),
  customerId: uuid("customer_id"),
  contactId: uuid("contact_id"),
  identityId: uuid("identity_id"),
  departmentId: uuid("department_id"),
  assignedEmployeeId: uuid("assigned_employee_id"),
  subject: text("subject").notNull().default(""),
  status: text("status").notNull().default("new"),
  priority: text("priority").notNull().default("normal"),
  /** Separate from lifecycle status: unassigned | ai_handling | human_handling | ai_copilot */
  handlingMode: text("handling_mode").notNull().default("unassigned"),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
  lastActivityAt: timestamp("last_activity_at", { withTimezone: true }).notNull().defaultNow(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  assignmentVersion: integer("assignment_version").notNull().default(1),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const conversationEvents = pgTable("conversation_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  conversationId: uuid("conversation_id").notNull(),
  kind: text("kind").notNull(),
  fromValue: text("from_value").notNull().default(""),
  toValue: text("to_value").notNull().default(""),
  fromEmployeeId: uuid("from_employee_id"),
  toEmployeeId: uuid("to_employee_id"),
  actorId: uuid("actor_id"),
  reason: text("reason").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const conversationReads = pgTable("conversation_reads", {
  organizationId: tenantColumn(),
  conversationId: uuid("conversation_id").notNull(),
  userId: uuid("user_id").notNull(),
  lastReadAt: timestamp("last_read_at", { withTimezone: true }),
}, (table) => [primaryKey({ columns: [table.conversationId, table.userId] })]);

export const messages = pgTable("messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  conversationId: uuid("conversation_id").notNull(),
  direction: text("direction").notNull(),
  recordingState: text("recording_state").notNull().default("recorded"),
  externalDelivery: text("external_delivery").notNull().default(""),
  externalRef: text("external_ref").notNull().default(""),
  messageType: text("message_type").notNull().default("text"),
  body: text("body").notNull().default(""),
  replyToId: uuid("reply_to_id"),
  senderLabel: text("sender_label").notNull().default(""),
  /** human | ai | ai_assisted | customer | integration | system */
  actorKind: text("actor_kind").notNull().default("human"),
  actorEmployeeId: uuid("actor_employee_id"),
  ownershipVersionAtSend: integer("ownership_version_at_send"),
  provenance: text("provenance").notNull().default(""),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  // WhatsApp's provider timestamps have second precision. The receipt sequence breaks same-second ties.
  receiptSequence: bigint("receipt_sequence", { mode: "number" }).default(sql`nextval('message_receipt_sequence')`),
}, (table) => [
  uniqueIndex("messages_id_org_conversation").on(table.id, table.organizationId, table.conversationId),
]);

export const whatsappOrderRequests = pgTable("whatsapp_order_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  conversationId: uuid("conversation_id").notNull(),
  sourceMessageId: uuid("source_message_id").notNull(),
  latestMessageId: uuid("latest_message_id").notNull(),
  closedThroughMessageId: uuid("closed_through_message_id"),
  customerId: uuid("customer_id"),
  status: text("status", { enum: ["requested", "reviewed", "closed"] }).notNull().default("requested"),
  department: text("department", { enum: ["Flowers", "Events", "Other"] }),
  customerKind: text("customer_kind", { enum: ["business", "individual", "unknown"] }).notNull().default("unknown"),
  requestedProduct: text("requested_product"),
  quantity: text("quantity"),
  deliveryDate: text("delivery_date"),
  city: text("city"),
  budget: text("budget"),
  budgetCurrency: text("budget_currency"),
  summary: text("summary"),
  requirements: text("requirements"),
  adapterKey: text("adapter_key").notNull(),
  reviewedDepartment: text("reviewed_department", { enum: ["Flowers", "Events", "Other"] }),
  reviewedCustomerKind: text("reviewed_customer_kind", { enum: ["business", "individual", "unknown"] }),
  reviewedProductReference: text("reviewed_product_reference"),
  reviewedBy: uuid("reviewed_by").references(() => users.id),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("whatsapp_requests_open_conversation").on(table.organizationId, table.conversationId).where(sql`${table.status} = 'requested'`),
  uniqueIndex("whatsapp_requests_source_message").on(table.organizationId, table.sourceMessageId),
  index("whatsapp_requests_org_updated").on(table.organizationId, table.updatedAt, table.id),
  index("whatsapp_requests_conversation_closed").on(table.organizationId, table.conversationId, table.closedAt),
  foreignKey({ name: "whatsapp_requests_conversation_fk", columns: [table.conversationId, table.organizationId], foreignColumns: [conversations.id, conversations.organizationId] }),
  foreignKey({ name: "whatsapp_requests_customer_fk", columns: [table.customerId, table.organizationId], foreignColumns: [customers.id, customers.organizationId] }),
  foreignKey({ name: "whatsapp_requests_source_fk", columns: [table.sourceMessageId, table.organizationId, table.conversationId], foreignColumns: [messages.id, messages.organizationId, messages.conversationId] }),
  foreignKey({ name: "whatsapp_requests_latest_fk", columns: [table.latestMessageId, table.organizationId, table.conversationId], foreignColumns: [messages.id, messages.organizationId, messages.conversationId] }),
  foreignKey({ name: "whatsapp_requests_fence_fk", columns: [table.closedThroughMessageId, table.organizationId, table.conversationId], foreignColumns: [messages.id, messages.organizationId, messages.conversationId] }),
  check("whatsapp_requests_department_ck", sql`${table.department} in ('Flowers', 'Events', 'Other') and ${table.reviewedDepartment} in ('Flowers', 'Events', 'Other')`),
  check("whatsapp_requests_kind_ck", sql`${table.customerKind} in ('business', 'individual', 'unknown') and ${table.reviewedCustomerKind} in ('business', 'individual', 'unknown')`),
  check("whatsapp_requests_lifecycle_ck", sql`
    (${table.status} = 'requested' and ${table.closedAt} is null and ${table.closedThroughMessageId} is null and ${table.reviewedBy} is null
      and ${table.reviewedDepartment} is null and ${table.reviewedCustomerKind} is null and ${table.reviewedProductReference} is null)
    or (${table.status} in ('reviewed', 'closed') and ${table.closedAt} is not null and ${table.closedThroughMessageId} is not null and ${table.reviewedBy} is not null
      and ((${table.status} = 'reviewed' and ${table.reviewedDepartment} is not null and ${table.reviewedCustomerKind} is not null
        and ${table.reviewedProductReference} is not null and btrim(${table.reviewedProductReference}) <> '')
        or (${table.status} = 'closed' and ${table.reviewedDepartment} is null and ${table.reviewedCustomerKind} is null and ${table.reviewedProductReference} is null)))
  `),
]);

/** Pending AI generations. Invalidated when ownershipVersion no longer matches. */
export const aiDispatchJobs = pgTable("ai_dispatch_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  conversationId: uuid("conversation_id").notNull(),
  expectedOwnershipVersion: integer("expected_ownership_version").notNull(),
  status: text("status").notNull().default("pending"),
  suggestionBody: text("suggestion_body").notNull().default(""),
  adapterKey: text("adapter_key").notNull().default("fake"),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  invalidatedAt: timestamp("invalidated_at", { withTimezone: true }),
  dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
});

export const messageAttachments = pgTable("message_attachments", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  messageId: uuid("message_id").notNull(),
  fileName: text("file_name").notNull().default(""),
  contentType: text("content_type").notNull().default(""),
  byteSize: integer("byte_size").notNull().default(0),
  storageState: text("storage_state").notNull().default("metadata_only"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketCounters = pgTable("ticket_counters", {
  organizationId: uuid("organization_id").primaryKey(),
  nextValue: integer("next_value").notNull().default(1),
});

export const ticketCategories = pgTable("ticket_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  enabled: boolean("enabled").notNull().default(true),
});

export const ticketStatuses = pgTable("ticket_statuses", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  kind: text("kind").notNull().default("open"),
  requiresSummary: boolean("requires_summary").notNull().default(false),
  enabled: boolean("enabled").notNull().default(true),
});

export const ticketPriorities = pgTable("ticket_priorities", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  key: text("key").notNull(),
  name: text("name").notNull(),
  nameAr: text("name_ar").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  enabled: boolean("enabled").notNull().default(true),
});

export const tickets = pgTable("tickets", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  ticketNumber: text("ticket_number").notNull(),
  customerId: uuid("customer_id"),
  contactId: uuid("contact_id"),
  conversationId: uuid("conversation_id"),
  leadId: uuid("lead_id"),
  categoryId: uuid("category_id"),
  subject: text("subject").notNull(),
  description: text("description").notNull().default(""),
  source: text("source").notNull().default("manual"),
  departmentId: uuid("department_id"),
  assignedEmployeeId: uuid("assigned_employee_id"),
  priority: text("priority").notNull().default("normal"),
  status: text("status").notNull().default("new"),
  dueOn: date("due_on"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  resolutionSummary: text("resolution_summary").notNull().default(""),
  reopenReason: text("reopen_reason").notNull().default(""),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  assignmentVersion: integer("assignment_version").notNull().default(1),
  requirementsJson: jsonb("requirements_json").$type<Record<string, string>>().notNull().default({}),
  missingFieldsJson: jsonb("missing_fields_json").$type<string[]>().notNull().default([]),
  extractionStatus: text("extraction_status").notNull().default("none"),
  lastExtractionAt: timestamp("last_extraction_at", { withTimezone: true }),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketFieldProvenance = pgTable("ticket_field_provenance", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  ticketId: uuid("ticket_id").notNull(),
  fieldKey: text("field_key").notNull(),
  fieldValue: text("field_value").notNull().default(""),
  sourceKind: text("source_kind").notNull().default("ai"),
  confirmedByHuman: boolean("confirmed_by_human").notNull().default(false),
  messageId: uuid("message_id"),
  extractionJobId: uuid("extraction_job_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const ticketExtractionJobs = pgTable("ticket_extraction_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  conversationId: uuid("conversation_id").notNull(),
  ticketId: uuid("ticket_id"),
  messageId: uuid("message_id").notNull(),
  externalMessageRef: text("external_message_ref").notNull().default(""),
  adapterKey: text("adapter_key").notNull().default("fake"),
  status: text("status").notNull().default("pending"),
  requestFingerprint: text("request_fingerprint").notNull(),
  extractedJson: jsonb("extracted_json").$type<Record<string, string>>().notNull().default({}),
  missingFieldsJson: jsonb("missing_fields_json").$type<string[]>().notNull().default([]),
  errorText: text("error_text").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

export const ticketConversationLinks = pgTable("ticket_conversation_links", {
  organizationId: tenantColumn(),
  ticketId: uuid("ticket_id").notNull(),
  conversationId: uuid("conversation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [primaryKey({ columns: [table.ticketId, table.conversationId] })]);

export const ticketEvents = pgTable("ticket_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  ticketId: uuid("ticket_id").notNull(),
  kind: text("kind").notNull(),
  fromValue: text("from_value").notNull().default(""),
  toValue: text("to_value").notNull().default(""),
  fromEmployeeId: uuid("from_employee_id"),
  toEmployeeId: uuid("to_employee_id"),
  actorId: uuid("actor_id"),
  reason: text("reason").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const internalNotes = pgTable("internal_notes", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  customerId: uuid("customer_id"),
  leadId: uuid("lead_id"),
  conversationId: uuid("conversation_id"),
  ticketId: uuid("ticket_id"),
  body: text("body").notNull(),
  actorId: uuid("actor_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn(),
  userId: uuid("user_id").notNull(),
  kind: text("kind").notNull(),
  recordType: text("record_type").notNull(),
  recordId: uuid("record_id").notNull(),
  body: text("body").notNull().default(""),
  dedupeKey: text("dedupe_key").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const chocolateSalesLines = pgTable(
  "chocolate_sales_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    department: text("department").notNull().default("Chocolate"),
    invoiceNumber: text("invoice_number").notNull(),
    salesInvoiceId: uuid("sales_invoice_id"),
    leadReference: text("lead_reference"),
    productName: text("product_name").notNull().default(""),
    quantity: numeric("quantity", { precision: 18, scale: 4 }),
    netSales: numeric("net_sales", { precision: 18, scale: 4 }),
    salesperson: text("salesperson").notNull().default(""),
    lineTotal: numeric("line_total", { precision: 18, scale: 4 }),
    boxesTraysRevenue: numeric("boxes_trays_revenue", { precision: 18, scale: 4 }),
    externalLineKey: text("external_line_key").notNull(),
    importBatchId: uuid("import_batch_id"),
    sourceSheet: text("source_sheet").notNull().default(""),
    sourceRow: integer("source_row"),
    recordVersion: integer("record_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("chocolate_lines_identity").on(table.organizationId, table.department, table.invoiceNumber, table.externalLineKey),
    index("chocolate_lines_invoice").on(table.organizationId, table.invoiceNumber),
    index("chocolate_lines_header").on(table.organizationId, table.salesInvoiceId),
  ],
);

export const expectedInvoices = pgTable(
  "expected_invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    department: text("department").notNull(),
    expectedReference: text("expected_reference").notNull(),
    leadReference: text("lead_reference"),
    salesperson: text("salesperson").notNull().default(""),
    expectedAmount: numeric("expected_amount", { precision: 18, scale: 4 }),
    expectedOn: date("expected_on"),
    managerApprovalReference: text("manager_approval_reference"),
    importedMatchCount: integer("imported_match_count"),
    sourceSystem: text("source_system").notNull().default(""),
    sourceSheet: text("source_sheet").notNull().default(""),
    sourceRow: integer("source_row"),
    recordVersion: integer("record_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("expected_invoices_identity").on(table.organizationId, table.department, table.expectedReference),
    index("expected_invoices_lead").on(table.organizationId, table.leadReference),
  ],
);

export const reconciliationCases = pgTable(
  "reconciliation_cases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    expectedInvoiceId: uuid("expected_invoice_id").notNull().references(() => expectedInvoices.id),
    salesInvoiceId: uuid("sales_invoice_id"),
    state: text("state").notNull(),
    matchCount: integer("match_count").notNull().default(0),
    matchBasis: text("match_basis").notNull().default("department+invoice_reference"),
    expectedAmount: numeric("expected_amount", { precision: 18, scale: 4 }),
    importedAmount: numeric("imported_amount", { precision: 18, scale: 4 }),
    notes: text("notes").notNull().default(""),
    reviewerId: uuid("reviewer_id"),
    recordVersion: integer("record_version").notNull().default(1),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("reconciliation_cases_expected").on(table.organizationId, table.expectedInvoiceId),
    index("reconciliation_cases_state").on(table.organizationId, table.state),
    index("reconciliation_cases_invoice").on(table.organizationId, table.salesInvoiceId),
  ],
);

export const financeExceptions = pgTable(
  "finance_exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    invoiceId: uuid("invoice_id").references(() => salesInvoices.id, { onDelete: "cascade" }),
    expectedInvoiceId: uuid("expected_invoice_id"),
    category: text("category").notNull(),
    severity: text("severity").notNull().default("review"),
    sourceRule: text("source_rule").notNull(),
    status: text("status").notNull().default("open"),
    assignedTo: uuid("assigned_to"),
    resolutionNotes: text("resolution_notes").notNull().default(""),
    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    recordVersion: integer("record_version").notNull().default(1),
  },
  (table) => [
    uniqueIndex("finance_exceptions_invoice_category").on(table.organizationId, table.invoiceId, table.category),
    index("finance_exceptions_status").on(table.organizationId, table.status, table.category),
  ],
);

export const financeExceptionEvents = pgTable("finance_exception_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  exceptionId: uuid("exception_id").notNull().references(() => financeExceptions.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id"),
  action: text("action").notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const financeApprovals = pgTable(
  "finance_approvals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    subjectType: text("subject_type").notNull(),
    subjectId: uuid("subject_id").notNull(),
    action: text("action").notNull(),
    state: text("state").notNull(),
    notes: text("notes").notNull().default(""),
    rejectionReason: text("rejection_reason").notNull().default(""),
    reopenReason: text("reopen_reason").notNull().default(""),
    reviewerId: uuid("reviewer_id"),
    recordVersion: integer("record_version").notNull(),
    formulaVersions: jsonb("formula_versions").$type<Record<string, string>>().notNull().default({}),
    inputSnapshot: jsonb("input_snapshot").notNull().default({}),
    resultSnapshot: jsonb("result_snapshot").notNull().default({}),
    reportingPeriod: text("reporting_period"),
    supersedesId: uuid("supersedes_id"),
    idempotencyKey: text("idempotency_key").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("finance_approvals_subject").on(table.organizationId, table.subjectType, table.subjectId, table.createdAt),
    index("finance_approvals_created").on(table.organizationId, table.createdAt),
  ],
);

export const externalOrderRefs = pgTable(
  "external_order_refs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    sourceSystem: text("source_system").notNull(),
    externalOrderId: text("external_order_id").notNull(),
    customerId: uuid("customer_id"),
    leadId: uuid("lead_id"),
    department: text("department").notNull().default(""),
    orderDate: date("order_date"),
    authorizedValue: numeric("authorized_value", { precision: 18, scale: 4 }),
    orderStatus: text("order_status").notNull().default("requested"),
    executionStatus: text("execution_status").notNull().default(""),
    invoiceReference: text("invoice_reference").notNull().default(""),
    sourceVersion: text("source_version").notNull().default(""),
    authoritative: boolean("authoritative").notNull().default(false),
    paymentStatus: text("payment_status").notNull().default(""),
    amountPaid: numeric("amount_paid", { precision: 18, scale: 4 }),
    paymentDueOn: date("payment_due_on"),
    deliveryStatus: text("delivery_status").notNull().default(""),
    promisedAt: timestamp("promised_at", { withTimezone: true }),
    cancelReason: text("cancel_reason").notNull().default(""),
    refundStatus: text("refund_status").notNull().default(""),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    createdBy: uuid("created_by"),
    recordVersion: integer("record_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("external_order_refs_identity").on(table.organizationId, table.sourceSystem, table.externalOrderId),
    index("external_order_refs_lead").on(table.organizationId, table.leadId),
    index("external_order_refs_customer").on(table.organizationId, table.customerId),
    index("external_order_refs_department").on(table.organizationId, table.department),
  ],
);

export const operationalEvidence = pgTable(
  "operational_evidence",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    department: text("department").notNull().default(""),
    employeeId: uuid("employee_id"),
    customerId: uuid("customer_id"),
    leadId: uuid("lead_id"),
    externalOrderRefId: uuid("external_order_ref_id"),
    evidenceType: text("evidence_type").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    notes: text("notes").notNull().default(""),
    reviewerId: uuid("reviewer_id"),
    reviewOutcome: text("review_outcome").notNull().default(""),
    recordVersion: integer("record_version").notNull().default(1),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("operational_evidence_lookup").on(table.organizationId, table.department, table.occurredAt)],
);

export const operationalHandovers = pgTable(
  "operational_handovers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    department: text("department").notNull().default(""),
    leadId: uuid("lead_id"),
    externalOrderRefId: uuid("external_order_ref_id"),
    handoverStatus: text("handover_status").notNull().default("pending"),
    evidenceNote: text("evidence_note").notNull().default(""),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    actorId: uuid("actor_id"),
    // JD §4.4 structured form (0028). formState is null on legacy quick records.
    formState: text("form_state"),
    customerId: uuid("customer_id"),
    orderNumber: text("order_number").notNull().default(""),
    service: text("service").notNull().default(""),
    specification: text("specification").notNull().default(""),
    quantity: numeric("quantity", { precision: 18, scale: 4 }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    location: text("location").notNull().default(""),
    approvedPrice: numeric("approved_price", { precision: 18, scale: 4 }),
    approvedDiscount: numeric("approved_discount", { precision: 18, scale: 4 }),
    paymentStatus: text("payment_status").notNull().default(""),
    specialRequirements: text("special_requirements").notNull().default(""),
    returnGaps: text("return_gaps").array().notNull().default([]),
    returnCount: integer("return_count").notNull().default(0),
    submittedBy: uuid("submitted_by"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    reviewedBy: uuid("reviewed_by"),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    recordVersion: integer("record_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("operational_handovers_status").on(table.organizationId, table.handoverStatus)],
);

export const salesTargets = pgTable(
  "sales_targets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    scope: text("scope").notNull(),
    employeeId: uuid("employee_id"),
    department: text("department").notNull().default(""),
    periodLabel: text("period_label").notNull(),
    targetType: text("target_type").notNull(),
    targetValue: numeric("target_value", { precision: 18, scale: 4 }).notNull(),
    targetCommission: numeric("target_commission", { precision: 18, scale: 4 }),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("draft"),
    recordVersion: integer("record_version").notNull().default(1),
    createdBy: uuid("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("sales_targets_version").on(table.organizationId, table.scope, table.department, table.periodLabel, table.targetType, table.version, table.employeeId),
  ],
);

export const kpiSets = pgTable("kpi_sets", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  code: text("code").notNull(),
  name: text("name").notNull(),
  roleCode: text("role_code").notNull(),
  department: text("department").notNull().default(""),
  version: integer("version").notNull().default(1),
  status: text("status").notNull().default("draft"),
  sourceRef: text("source_ref").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id),
  submittedBy: uuid("submitted_by").references(() => users.id),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  approvedBy: uuid("approved_by").references(() => users.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  activatedAt: timestamp("activated_at", { withTimezone: true }),
  retiredAt: timestamp("retired_at", { withTimezone: true }),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const kpiItems = pgTable("kpi_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  setId: uuid("set_id").notNull().references(() => kpiSets.id),
  key: text("key").notNull(),
  label: text("label").notNull(),
  weight: numeric("weight", { precision: 7, scale: 4 }).notNull(),
  metricKey: text("metric_key"),
  targetValue: numeric("target_value", { precision: 18, scale: 4 }),
  targetUnit: text("target_unit").notNull().default("percent"),
  sourceRef: text("source_ref").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const kpiEvents = pgTable("kpi_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  setId: uuid("set_id").notNull().references(() => kpiSets.id),
  actorId: uuid("actor_id").references(() => users.id),
  fromStatus: text("from_status").notNull().default(""),
  toStatus: text("to_status").notNull(),
  note: text("note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const kpiSnapshots = pgTable("kpi_snapshots", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  setId: uuid("set_id").notNull().references(() => kpiSets.id),
  setVersion: integer("set_version").notNull(),
  setStatus: text("set_status").notNull(),
  subjectType: text("subject_type").notNull(),
  employeeId: uuid("employee_id").references(() => employees.id),
  department: text("department").notNull().default(""),
  periodLabel: text("period_label").notNull(),
  score: numeric("score", { precision: 9, scale: 4 }),
  coverage: numeric("coverage", { precision: 7, scale: 4 }).notNull().default("0"),
  details: jsonb("details").$type<unknown[]>().notNull().default([]),
  status: text("status").notNull().default("recorded"),
  recordedBy: uuid("recorded_by").references(() => users.id),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedBy: uuid("reviewed_by").references(() => users.id),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewNote: text("review_note").notNull().default(""),
});

export const operationalIncidents = pgTable("operational_incidents", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  incidentNumber: text("incident_number").notNull(),
  incidentDate: date("incident_date").notNull(),
  leadRef: text("lead_ref").notNull().default(""),
  department: text("department").notNull().default(""),
  responsibleEmployeeId: uuid("responsible_employee_id").references(() => employees.id),
  incidentType: text("incident_type").notNull(),
  severity: text("severity").notNull(),
  preventable: boolean("preventable"),
  substantiated: boolean("substantiated"),
  clientComplaint: boolean("client_complaint"),
  financialImpact: boolean("financial_impact"),
  managerVerified: boolean("manager_verified").notNull().default(false),
  verifiedBy: uuid("verified_by").references(() => users.id),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  notes: text("notes").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const eventDateChanges = pgTable("event_date_changes", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  changeNumber: text("change_number").notNull(),
  leadRef: text("lead_ref").notNull(),
  department: text("department").notNull().default(""),
  requestDate: date("request_date").notNull(),
  currentEventDate: date("current_event_date"),
  requestedDate: date("requested_date").notNull(),
  clientEvidence: text("client_evidence").notNull().default(""),
  approved: boolean("approved"),
  approvedBy: uuid("approved_by").references(() => users.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  calendarUpdated: boolean("calendar_updated").notNull().default(false),
  finalDate: date("final_date"),
  notes: text("notes").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Marketing Operations › Campaign Spend. Campaign ID is the client's own code. */
export const marketingCampaigns = pgTable("marketing_campaigns", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  code: text("code").notNull(),
  name: text("name").notNull(),
  channel: text("channel").notNull().default(""),
  paid: boolean("paid").notNull().default(true),
  department: text("department").notNull().default(""),
  startDate: date("start_date"),
  endDate: date("end_date"),
  budget: numeric("budget", { precision: 18, scale: 4 }),
  status: text("status").notNull().default("planned"),
  createdBy: uuid("created_by").references(() => users.id),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Monthly actual spend per campaign. Only finance-verified spend enters cost per lead. */
export const marketingSpend = pgTable("marketing_spend", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  campaignId: uuid("campaign_id").notNull().references(() => marketingCampaigns.id),
  month: date("month").notNull(),
  amount: numeric("amount", { precision: 18, scale: 4 }).notNull(),
  evidence: text("evidence").notNull(),
  enteredBy: uuid("entered_by").references(() => users.id),
  financeVerified: boolean("finance_verified").notNull().default(false),
  verifiedBy: uuid("verified_by").references(() => users.id),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Marketing Operations › Lead Registry. One marketing-verified acquisition source per lead. */
export const leadAttributions = pgTable("lead_attributions", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  leadId: uuid("lead_id").notNull().references(() => leads.id),
  campaignId: uuid("campaign_id").references(() => marketingCampaigns.id),
  source: text("source").notNull(),
  channel: text("channel").notNull().default(""),
  paid: boolean("paid"),
  evidence: text("evidence").notNull(),
  verifiedBy: uuid("verified_by").references(() => users.id),
  verifiedAt: timestamp("verified_at", { withTimezone: true }).notNull().defaultNow(),
  recordVersion: integer("record_version").notNull().default(1),
});

/** Partner Control. A case closes only when all four confirmations are recorded and no exception is open. */
export const partnerCases = pgTable("partner_cases", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  caseNumber: text("case_number").notNull(),
  month: date("month").notNull(),
  partner: text("partner").notNull(),
  leadRef: text("lead_ref").notNull().default(""),
  invoiceRef: text("invoice_ref").notNull(),
  partnerItem: text("partner_item").notNull().default(""),
  coordinationBy: uuid("coordination_by").references(() => users.id),
  coordinationAt: timestamp("coordination_at", { withTimezone: true }),
  financeBy: uuid("finance_by").references(() => users.id),
  financeAt: timestamp("finance_at", { withTimezone: true }),
  warehouseBy: uuid("warehouse_by").references(() => users.id),
  warehouseAt: timestamp("warehouse_at", { withTimezone: true }),
  reconciliationBy: uuid("reconciliation_by").references(() => users.id),
  reconciliationAt: timestamp("reconciliation_at", { withTimezone: true }),
  exception: text("exception").notNull().default(""),
  exceptionResolvedAt: timestamp("exception_resolved_at", { withTimezone: true }),
  evidence: text("evidence").notNull().default(""),
  notes: text("notes").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One row per (department, invoice number) that has ever had more than one imported copy. */
export const invoiceDuplicateGroups = pgTable(
  "invoice_duplicate_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    department: text("department").notNull(),
    invoiceNumber: text("invoice_number").notNull(),
    status: text("status").notNull().default("unresolved"),
    memberCount: integer("member_count").notNull().default(0),
    effectiveCount: integer("effective_count").notNull().default(0),
    note: text("note").notNull().default(""),
    resolvedBy: uuid("resolved_by").references(() => users.id),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    recordVersion: integer("record_version").notNull().default(1),
    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("invoice_duplicate_groups_key").on(table.organizationId, table.department, table.invoiceNumber)],
);

export const invoiceDuplicateEvents = pgTable("invoice_duplicate_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  groupId: uuid("group_id").notNull().references(() => invoiceDuplicateGroups.id, { onDelete: "cascade" }),
  invoiceId: uuid("invoice_id").references(() => salesInvoices.id),
  actorId: uuid("actor_id").references(() => users.id),
  action: text("action").notNull(),
  reason: text("reason").notNull().default(""),
  evidence: text("evidence").notNull().default(""),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const integrationOutbox = pgTable(
  "integration_outbox",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    eventType: text("event_type").notNull(),
    sourceApplication: text("source_application").notNull().default("plu"),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    entityVersion: integer("entity_version").notNull(),
    correlationId: text("correlation_id").notNull(),
    dedupKey: text("dedup_key").notNull(),
    payload: jsonb("payload").notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    deliveryStatus: text("delivery_status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
    lastError: text("last_error").notNull().default(""),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  },
  (table) => [uniqueIndex("integration_outbox_dedup").on(table.organizationId, table.dedupKey)],
);

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: uuid("organization_id").default(sql`app_current_org()`).references(() => organizations.id),
  actorId: uuid("actor_id").references(() => users.id),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id").notNull(),
  before: jsonb("before"),
  after: jsonb("after"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Owner Payroll — LIVE. Operational formulas EQ-PAY-002/003/004. Identity is month+department+employee name (not Excel row position). */
export const ownerPayrollRows = pgTable(
  "owner_payroll_rows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    employeeId: uuid("employee_id").references(() => employees.id),
    periodMonth: date("period_month").notNull(),
    department: text("department").notNull().default(""),
    employeeName: text("employee_name").notNull(),
    roleLabel: text("role_label").notNull().default(""),
    salaryPayable: numeric("salary_payable", { precision: 18, scale: 4 }),
    approvedAdditions: numeric("approved_additions", { precision: 18, scale: 4 }),
    approvedDeductions: numeric("approved_deductions", { precision: 18, scale: 4 }),
    salesVariablePay: numeric("sales_variable_pay", { precision: 18, scale: 4 }),
    backendBonus: numeric("backend_bonus", { precision: 18, scale: 4 }),
    finalPayroll: numeric("final_payroll", { precision: 18, scale: 4 }),
    monthLocked: text("month_locked").notNull().default(""),
    incentiveVerified: text("incentive_verified").notNull().default(""),
    ownerApproval: text("owner_approval").notNull().default(""),
    payrollStatus: text("payroll_status").notNull().default(""),
    transferDate: date("transfer_date"),
    transferReference: text("transfer_reference").notNull().default(""),
    notes: text("notes").notNull().default(""),
    sourceWorkbook: text("source_workbook").notNull().default(""),
    sourceSheet: text("source_sheet").notNull().default(""),
    sourceRow: integer("source_row"),
    importBatchId: uuid("import_batch_id"),
    validationStatus: text("validation_status").notNull().default("valid"),
    recordVersion: integer("record_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("owner_payroll_identity").on(table.organizationId, table.periodMonth, table.department, table.employeeName),
    index("owner_payroll_org_month").on(table.organizationId, table.periodMonth),
    index("owner_payroll_org_employee").on(table.organizationId, table.employeeId),
    index("owner_payroll_org_status").on(table.organizationId, table.payrollStatus),
  ],
);

/** Owner Month-End — LIVE. Aggregates imported as source values; not recalculated into invoice GP. */
export const ownerMonthEndRows = pgTable(
  "owner_month_end_rows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    periodMonth: date("period_month").notNull(),
    department: text("department").notNull(),
    targetEgp: numeric("target_egp", { precision: 18, scale: 4 }),
    verifiedRevenueEgp: numeric("verified_revenue_egp", { precision: 18, scale: 4 }),
    achievementPct: numeric("achievement_pct", { precision: 18, scale: 8 }),
    commissionableGpEgp: numeric("commissionable_gp_egp", { precision: 18, scale: 4 }),
    kpiScorePct: numeric("kpi_score_pct", { precision: 18, scale: 8 }),
    kpiRewardEgp: numeric("kpi_reward_egp", { precision: 18, scale: 4 }),
    salesCommissionEgp: numeric("sales_commission_egp", { precision: 18, scale: 4 }),
    totalVariablePayEgp: numeric("total_variable_pay_egp", { precision: 18, scale: 4 }),
    postIncentiveNetProfitEgp: numeric("post_incentive_net_profit_egp", { precision: 18, scale: 4 }),
    postIncentiveMarginPct: numeric("post_incentive_margin_pct", { precision: 18, scale: 8 }),
    ownerApprovedSource: text("owner_approved_source").notNull().default(""),
    controlStatus: text("control_status").notNull().default(""),
    monthLocked: text("month_locked").notNull().default(""),
    sourceWorkbook: text("source_workbook").notNull().default(""),
    sourceSheet: text("source_sheet").notNull().default(""),
    sourceRow: integer("source_row"),
    importBatchId: uuid("import_batch_id"),
    valueProvenance: text("value_provenance").notNull().default("imported_source"),
    recordVersion: integer("record_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("owner_month_end_identity").on(table.organizationId, table.periodMonth, table.department),
    index("owner_month_end_org_month").on(table.organizationId, table.periodMonth),
  ],
);

export const importQuarantineRows = pgTable(
  "import_quarantine_rows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    importBatchId: uuid("import_batch_id"),
    sourceWorkbook: text("source_workbook").notNull().default(""),
    sourceSheet: text("source_sheet").notNull().default(""),
    sourceRow: integer("source_row"),
    entityHint: text("entity_hint").notNull().default(""),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    reason: text("reason").notNull().default(""),
    status: text("status").notNull().default("quarantined"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [index("import_quarantine_org_batch").on(table.organizationId, table.importBatchId)],
);

export const customerAddresses = pgTable(
  "customer_addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    customerId: uuid("customer_id").notNull(),
    label: text("label").notNull().default(""),
    line1: text("line1").notNull(),
    area: text("area").notNull().default(""),
    city: text("city").notNull().default(""),
    governorate: text("governorate").notNull().default(""),
    isDefault: boolean("is_default").notNull().default(false),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("customer_addresses_customer").on(table.organizationId, table.customerId),
    foreignKey({ columns: [table.customerId, table.organizationId], foreignColumns: [customers.id, customers.organizationId], name: "customer_addresses_customer_org_fk" }),
  ],
);

export const customerGroups = pgTable(
  "customer_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: tenantColumn().references(() => organizations.id),
    key: text("key").notNull(),
    name: text("name").notNull(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("customer_groups_org_key").on(table.organizationId, table.key),
    uniqueIndex("customer_groups_id_org").on(table.id, table.organizationId),
  ],
);

export const customerGroupMembers = pgTable(
  "customer_group_members",
  {
    organizationId: tenantColumn().references(() => organizations.id),
    customerId: uuid("customer_id").notNull(),
    groupId: uuid("group_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.customerId, table.groupId] }),
    index("customer_group_members_group").on(table.organizationId, table.groupId),
  ],
);

export const taskChecklistItems = pgTable("task_checklist_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  taskId: uuid("task_id").notNull(),
  body: text("body").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  doneAt: timestamp("done_at", { withTimezone: true }),
  doneBy: uuid("done_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const notificationRules = pgTable("notification_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  event: text("event").notNull(),
  recipient: text("recipient").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const leadRoutingRules = pgTable(
  "lead_routing_rules",
  {
    organizationId: tenantColumn().references(() => organizations.id),
    departmentId: uuid("department_id").notNull(),
    mode: text("mode").notNull().default("manual"),
    lastEmployeeId: uuid("last_employee_id"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.departmentId] })],
);

export const stageAutomations = pgTable("stage_automations", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  stageId: uuid("stage_id").notNull(),
  createTaskTitle: text("create_task_title").notNull().default(""),
  createTaskDueDays: integer("create_task_due_days"),
  notify: boolean("notify").notNull().default(false),
  requiredFields: text("required_fields").array().notNull().default([]),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const internalRequests = pgTable("internal_requests", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  type: text("type").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  requesterUserId: uuid("requester_user_id").notNull().references(() => users.id),
  reviewerEmployeeId: uuid("reviewer_employee_id").notNull(),
  status: text("status").notNull().default("submitted"),
  startsOn: date("starts_on"),
  endsOn: date("ends_on"),
  decisionNote: text("decision_note").notNull().default(""),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Phase 4: communications and marketing (0026).
export const messageTemplates = pgTable("message_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  channel: text("channel").notNull(),
  name: text("name").notNull(),
  language: text("language").notNull(),
  category: text("category").notNull(),
  subject: text("subject").notNull().default(""),
  body: text("body").notNull(),
  status: text("status").notNull().default("draft"),
  statusNote: text("status_note").notNull().default(""),
  createdBy: uuid("created_by").references(() => users.id),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketingAudiences = pgTable("marketing_audiences", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  name: text("name").notNull(),
  filters: jsonb("filters").$type<Record<string, string>>().notNull().default({}),
  createdBy: uuid("created_by").references(() => users.id),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const campaignSends = pgTable("campaign_sends", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  name: text("name").notNull(),
  channel: text("channel").notNull(),
  templateId: uuid("template_id").notNull(),
  audienceId: uuid("audience_id").notNull(),
  status: text("status").notNull().default("draft"),
  error: text("error").notNull().default(""),
  recipientCount: integer("recipient_count"),
  jobId: uuid("job_id"),
  createdBy: uuid("created_by").references(() => users.id),
  queuedBy: uuid("queued_by").references(() => users.id),
  queuedAt: timestamp("queued_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const campaignRecipients = pgTable("campaign_recipients", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  sendId: uuid("send_id").notNull(),
  customerId: uuid("customer_id").notNull(),
  status: text("status").notNull().default("queued"),
  externalRef: text("external_ref").notNull().default(""),
  error: text("error").notNull().default(""),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketingSettings = pgTable("marketing_settings", {
  organizationId: uuid("organization_id").primaryKey().default(sql`app_current_org()`).references(() => organizations.id),
  whatsappCampaignsEnabled: boolean("whatsapp_campaigns_enabled").notNull().default(false),
  updatedBy: uuid("updated_by").references(() => users.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

// Phase 6: JD operations and commission data (0028).
export const technicalApprovalAlternates = pgTable(
  "technical_approval_alternates",
  {
    organizationId: tenantColumn().references(() => organizations.id),
    departmentId: uuid("department_id").notNull(),
    employeeId: uuid("employee_id").notNull(),
    appointedBy: uuid("appointed_by").notNull().references(() => users.id),
    appointedAt: timestamp("appointed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.organizationId, table.departmentId] })],
);

export const technicalApprovals = pgTable("technical_approvals", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  handoverId: uuid("handover_id").notNull(),
  departmentId: uuid("department_id").notNull(),
  requestedBy: uuid("requested_by").notNull().references(() => users.id),
  status: text("status").notNull().default("pending"),
  note: text("note").notNull().default(""),
  decidedBy: uuid("decided_by").references(() => users.id),
  decidedAs: text("decided_as"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const qualityChecklistTemplates = pgTable("quality_checklist_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  kind: text("kind").notNull(),
  name: text("name").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const qualityChecklistTemplateItems = pgTable("quality_checklist_template_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  templateId: uuid("template_id").notNull(),
  label: text("label").notNull(),
  required: boolean("required").notNull().default(true),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const qualityChecklistRuns = pgTable("quality_checklist_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  templateId: uuid("template_id").notNull(),
  kind: text("kind").notNull(),
  handoverId: uuid("handover_id").notNull(),
  status: text("status").notNull().default("open"),
  result: text("result"),
  startedBy: uuid("started_by").notNull().references(() => users.id),
  completedBy: uuid("completed_by").references(() => users.id),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const qualityChecklistRunItems = pgTable("quality_checklist_run_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  runId: uuid("run_id").notNull(),
  label: text("label").notNull(),
  required: boolean("required").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  answer: text("answer"),
  note: text("note").notNull().default(""),
  answeredBy: uuid("answered_by").references(() => users.id),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
});

export const materialLogEntries = pgTable("material_log_entries", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  entryType: text("entry_type").notNull(),
  item: text("item").notNull(),
  quantity: numeric("quantity", { precision: 18, scale: 4 }),
  unit: text("unit").notNull().default(""),
  cost: numeric("cost", { precision: 18, scale: 4 }),
  departmentId: uuid("department_id").notNull(),
  occurredOn: date("occurred_on").notNull(),
  reason: text("reason").notNull().default(""),
  handoverId: uuid("handover_id"),
  status: text("status").notNull().default("pending"),
  verifiedBy: uuid("verified_by").references(() => users.id),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verifyNote: text("verify_note").notNull().default(""),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const trainingCompetencies = pgTable("training_competencies", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  employeeId: uuid("employee_id").notNull(),
  competency: text("competency").notNull(),
  level: text("level").notNull().default("beginner"),
  targetOn: date("target_on"),
  status: text("status").notNull().default("planned"),
  notes: text("notes").notNull().default(""),
  signedOffBy: uuid("signed_off_by").references(() => users.id),
  signedOffAt: timestamp("signed_off_at", { withTimezone: true }),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const dailyUpdates = pgTable("daily_updates", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  employeeId: uuid("employee_id").notNull(),
  workDate: date("work_date").notNull(),
  done: text("done").notNull().default(""),
  blockers: text("blockers").notNull().default(""),
  plan: text("plan").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const commissionQueries = pgTable("commission_queries", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  employeeId: uuid("employee_id").notNull(),
  requesterUserId: uuid("requester_user_id").notNull().references(() => users.id),
  period: text("period").notNull(),
  line: text("line").notNull().default(""),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("open"),
  answer: text("answer").notNull().default(""),
  answeredBy: uuid("answered_by").references(() => users.id),
  answeredAt: timestamp("answered_at", { withTimezone: true }),
  closedNote: text("closed_note").notNull().default(""),
  closedBy: uuid("closed_by").references(() => users.id),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  recordVersion: integer("record_version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Phase 5 (0027): file folders with per-role grants, stored files, integration tokens and platform backup runs. */
export const fileFolders = pgTable("file_folders", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  name: text("name").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const fileFolderGrants = pgTable(
  "file_folder_grants",
  {
    organizationId: tenantColumn().references(() => organizations.id),
    folderId: uuid("folder_id").notNull(),
    roleId: uuid("role_id").notNull().references(() => roles.id),
    access: text("access").notNull(),
  },
  (table) => [primaryKey({ columns: [table.folderId, table.roleId] })],
);

export const storedFiles = pgTable("stored_files", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  folderId: uuid("folder_id").notNull(),
  originalName: text("original_name").notNull(),
  storageKey: uuid("storage_key").notNull().unique(),
  contentType: text("content_type").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  sha256: text("sha256").notNull(),
  customerId: uuid("customer_id").references(() => customers.id),
  leadId: uuid("lead_id").references(() => leads.id),
  uploadedBy: uuid("uploaded_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: uuid("deleted_by").references(() => users.id),
});

export const integrationTokens = pgTable("integration_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  organizationId: tenantColumn().references(() => organizations.id),
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  tokenPrefix: text("token_prefix").notNull(),
  scopes: text("scopes").array().notNull().default(sql`'{}'::text[]`),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  revokedBy: uuid("revoked_by").references(() => users.id),
});

/** Platform table: no organization_id, no tenant RLS. Read and queued through the organization.backups grants. */
export const backupRuns = pgTable("backup_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  trigger: text("trigger").notNull(),
  triggeredBy: uuid("triggered_by").references(() => users.id),
  status: text("status").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  fileName: text("file_name").notNull().default(""),
  sizeBytes: bigint("size_bytes", { mode: "number" }),
  error: text("error").notNull().default(""),
});
