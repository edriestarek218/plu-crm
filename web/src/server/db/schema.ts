import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  active: boolean("active").notNull().default(true),
});

export const roles = pgTable("roles", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull().unique(),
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

const tenantColumn = () => uuid("organization_id").notNull().default(sql`app_current_org()`);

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
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("sales_invoices_department_invoice").on(table.department, table.invoiceNumber),
  index("sales_invoices_org_department_invoice").on(table.organizationId, table.department, table.invoiceNumber),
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
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("contacts_org_customer").on(table.organizationId, table.customerId)],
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
    kind: text("kind").notNull(),
    eventType: text("event_type").notNull(),
    body: text("body").notNull().default(""),
    actorId: uuid("actor_id").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("customer_activities_customer").on(table.organizationId, table.customerId, table.createdAt)],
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
