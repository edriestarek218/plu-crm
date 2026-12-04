import { and, asc, eq, inArray, sql } from "drizzle-orm";
import Decimal from "decimal.js";
import { editableFieldText } from "@/lib/field-display";
import { normalizePercentageInput } from "@/lib/percentage";
import { RESERVED_FIELD_KEYS, RESERVED_SOURCE_HEADERS } from "@/lib/import-headers";
import { presentOperationalColumns, type CatalogField } from "@/lib/invoice-columns";
import { canManageStudio, type Session } from "./access";
import { supportsCalculations } from "./datasets/capabilities";
import { currentDb, withTenant } from "./tenant";
import {
  datasets,
  fieldPermissions,
  fieldRevisions,
  fieldValues,
  fields,
  formulaDependencies,
  formulaVersions,
  formulas,
  importFieldMappings,
  salesInvoices,
  type FieldValidation,
} from "./db/schema";
import { CONFIGURABLE_SOURCE_KINDS, FIELD_VALUE_TYPES, PROTECTED_FIELD_KEYS, isFieldValueType } from "@/lib/field-types";

const INVOICE_COLUMN = {
  department: "department",
  invoice_number: "invoiceNumber",
  lead_id: "leadId",
  order_date: "orderDate",
  subtotal: "subtotal",
  total_discount: "totalDiscount",
  delivery_customer_charge: "deliveryCustomerCharge",
  amount: "amount",
  material_packaging_cost: "materialPackagingCost",
  ososs_provisional_net_profit: "osossProvisionalNetProfit",
  ososs_customer_id: "osossCustomerId",
  actual_delivery_expense: "actualDeliveryExpense",
  other_direct_expenses: "otherDirectExpenses",
} as const;

export type FieldPermissionInput = { roleCode: string; canRead: boolean; canWrite: boolean };

export type FieldPresentationInput = {
  label: string;
  description: string;
  sortOrder: number;
  hidden: boolean;
  required: boolean;
  archived: boolean;
  labelAr?: string;
  readOnly?: boolean;
  validation?: FieldValidation;
  options?: string[];
  referenceDatasetKey?: string | null;
  defaultText?: string | null;
  permissions?: FieldPermissionInput[];
  importHeader?: string;
};

type Result<T> = { ok: true } & T | { ok: false; error: string };

function snapshot(field: typeof fields.$inferSelect) {
  return {
    key: field.key,
    label: field.label,
    labelAr: field.labelAr,
    description: field.description,
    dataType: field.dataType,
    sourceKind: field.sourceKind,
    sortOrder: field.sortOrder,
    hidden: field.hidden,
    required: field.required,
    archived: field.archived,
    readOnly: field.readOnly,
    protected: field.protected,
    defaultText: field.defaultText,
    validation: field.validation,
    options: field.options,
    referenceDatasetKey: field.referenceDatasetKey,
  };
}

async function revise(session: Session, fieldId: string, action: string, before: unknown, after: unknown) {
  await currentDb().insert(fieldRevisions).values({
    fieldId,
    actorId: session.userId,
    action,
    before,
    after,
  });
}

export async function fieldUsage(fieldKey: string) {
  const inputs = await currentDb()
    .select({
      formulaKey: formulas.key,
      formulaStatus: formulas.status,
      versionStatus: formulaVersions.status,
    })
    .from(formulaDependencies)
    .innerJoin(formulaVersions, eq(formulaVersions.id, formulaDependencies.versionId))
    .innerJoin(formulas, eq(formulas.id, formulaVersions.formulaId))
    .where(eq(formulaDependencies.fieldKey, fieldKey));
  const outputs = await currentDb()
    .select({ formulaKey: formulas.key, formulaStatus: formulas.status })
    .from(formulas)
    .where(eq(formulas.outputFieldKey, fieldKey));
  const mappings = await currentDb()
    .select({
      sourceHeader: importFieldMappings.sourceHeader,
      sourceColumn: importFieldMappings.sourceColumn,
      sourceWorkbook: importFieldMappings.sourceWorkbook,
    })
    .from(importFieldMappings)
    .where(eq(importFieldMappings.canonicalFieldKey, fieldKey));
  return { inputs, outputs, mappings };
}

function isReferenced(usage: Awaited<ReturnType<typeof fieldUsage>>) {
  return usage.inputs.length > 0 || usage.outputs.length > 0 || usage.mappings.length > 0;
}

function cleanOptions(options: string[] | undefined) {
  if (!options) return { ok: true as const, options: undefined };
  const cleaned = [...new Set(options.map((option) => option.trim()).filter(Boolean))];
  if (cleaned.length > 50 || cleaned.some((option) => option.length > 80)) {
    return { ok: false as const, error: "Select options are limited to 50 labels of 80 characters." };
  }
  return { ok: true as const, options: cleaned };
}

function cleanValidation(rules: FieldValidation | undefined) {
  if (!rules) return { ok: true as const, validation: undefined };
  if (rules.pattern && rules.pattern.length > 80) return { ok: false as const, error: "Validation pattern is too long." };
  if (rules.pattern) {
    try {
      RegExp(rules.pattern);
    } catch {
      return { ok: false as const, error: "Validation pattern is not a valid expression." };
    }
  }
  if (rules.maxLength !== undefined && (!Number.isInteger(rules.maxLength) || rules.maxLength < 1 || rules.maxLength > 20000)) {
    return { ok: false as const, error: "Maximum length must be a whole number." };
  }
  return { ok: true as const, validation: rules };
}

export function valueFits(nextType: string, raw: string) {
  if (raw.trim() === "") return false;
  if (nextType === "text" || nextType === "long_text" || nextType === "reference") return true;
  if (nextType === "date") return /^\d{4}-\d{2}-\d{2}$/.test(raw);
  if (nextType === "datetime") return !Number.isNaN(Date.parse(raw));
  if (nextType === "boolean") return raw === "true" || raw === "false";
  if (nextType === "single_select" || nextType === "multi_select") return true;
  try {
    const numeric = nextType === "percentage" ? normalizePercentageInput(raw) : { ok: true as const, points: raw };
    if (!numeric.ok) return false;
    const decimal = new Decimal(numeric.points);
    if (nextType === "integer") return decimal.isInteger();
    if (nextType === "decimal" || nextType === "currency" || nextType === "percentage") return true;
  } catch {
    return false;
  }
  return false;
}

function typeChangeKind(from: string, to: string) {
  if (from === to) return "same";
  const decimalFamily = new Set(["decimal", "currency", "percentage"]);
  if (from === "integer" && (to === "decimal" || decimalFamily.has(to))) return "safe";
  if (decimalFamily.has(from) && decimalFamily.has(to)) return "safe";
  if (from === "text" && to === "long_text") return "safe";
  if (from === "date" && to === "datetime") return "safe";
  return "incompatible";
}

async function storedRepresentations(field: typeof fields.$inferSelect) {
  const found: string[] = [];
  const column = INVOICE_COLUMN[field.key as keyof typeof INVOICE_COLUMN];
  if (column) {
    const rows = await currentDb().select().from(salesInvoices);
    for (const row of rows) {
      const value = row[column];
      if (value !== null && value !== undefined && String(value) !== "") found.push(String(value));
    }
  }
  const extras = await currentDb().select().from(fieldValues).where(eq(fieldValues.fieldId, field.id));
  for (const row of extras) {
    const value =
      row.valueText ??
      row.valueLongText ??
      (row.valueInteger !== null ? String(row.valueInteger) : null) ??
      row.valueDecimal ??
      (row.valueBoolean === null ? null : row.valueBoolean ? "true" : "false") ??
      row.valueDate ??
      (row.valueTimestamp ? row.valueTimestamp.toISOString() : null) ??
      (row.valueOptions ? row.valueOptions.join(",") : null);
    if (value !== null && value !== "") found.push(value);
  }
  return found;
}

async function migrateStoredValues(fieldId: string, from: string, to: string) {
  const rows = await currentDb().select().from(fieldValues).where(eq(fieldValues.fieldId, fieldId));
  for (const row of rows) {
    if (from === "integer" && (to === "decimal" || to === "currency" || to === "percentage") && row.valueInteger !== null) {
      await currentDb()
        .update(fieldValues)
        .set({ valueDecimal: String(row.valueInteger), valueInteger: null })
        .where(eq(fieldValues.id, row.id));
    }
    if (from === "text" && to === "long_text" && row.valueText !== null) {
      await currentDb()
        .update(fieldValues)
        .set({ valueLongText: row.valueText, valueText: null })
        .where(eq(fieldValues.id, row.id));
    }
    if (from === "date" && to === "datetime" && row.valueDate) {
      await currentDb()
        .update(fieldValues)
        .set({ valueTimestamp: new Date(`${row.valueDate}T00:00:00.000Z`), valueDate: null })
        .where(eq(fieldValues.id, row.id));
    }
  }
}

async function replacePermissions(fieldId: string, permissions: FieldPermissionInput[]) {
  await currentDb().delete(fieldPermissions).where(eq(fieldPermissions.fieldId, fieldId));
  const byRole = new Map(permissions.map((item) => [item.roleCode, item]));
  const owner = byRole.get("owner") ?? { roleCode: "owner", canRead: true, canWrite: false };
  byRole.set("owner", { ...owner, roleCode: "owner", canRead: true });
  const rows = [...byRole.values()].filter((item) => item.canRead || item.canWrite);
  if (rows.length) {
    await currentDb().insert(fieldPermissions).values(rows.map((item) => ({ fieldId, roleCode: item.roleCode, canRead: item.canRead, canWrite: item.canWrite && item.canRead })));
  }
}

export async function createDataset(session: Session, input: { key: string; name: string; nameAr?: string }) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  const key = input.key.trim();
  if (!/^[a-z][a-z0-9_]*$/.test(key)) return { ok: false as const, error: "Dataset key must be a lowercase identifier." };
  if (!input.name.trim()) return { ok: false as const, error: "Dataset name is required." };
  return withTenant(session, async () => {
    const existing = await currentDb().select().from(datasets).where(eq(datasets.key, key)).limit(1);
    if (existing.length) return { ok: false as const, error: "That dataset key already exists." };
    const [created] = await currentDb()
      .insert(datasets)
      .values({ key, name: input.name.trim(), nameAr: input.nameAr?.trim() ?? "" })
      .returning();
    return { ok: true as const, id: created.id };
  });
}

export async function createField(
  session: Session,
  input: {
    key: string;
    label: string;
    dataType: string;
    sourceKind: string;
    description: string;
    datasetKey?: string;
    labelAr?: string;
    required?: boolean;
    options?: string[];
    validation?: FieldValidation;
    referenceDatasetKey?: string;
    defaultText?: string;
    permissions?: FieldPermissionInput[];
    importHeader?: string;
  },
) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  const key = input.key.trim();
  if (!/^[a-z][a-z0-9_]*$/.test(key)) return { ok: false as const, error: "Column key must be a lowercase identifier." };
  if (!isFieldValueType(input.dataType)) return { ok: false as const, error: "That data type is not supported." };
  if (!(CONFIGURABLE_SOURCE_KINDS as readonly string[]).includes(input.sourceKind)) {
    return { ok: false as const, error: "Calculated columns come from a published formula." };
  }
  if (input.dataType === "reference" && input.sourceKind !== "reference") {
    return { ok: false as const, error: "A reference column needs the reference kind." };
  }
  if (input.sourceKind === "reference" && input.dataType !== "reference") {
    return { ok: false as const, error: "A reference column uses the reference type." };
  }
  const options = cleanOptions(input.options);
  if (!options.ok) return options;
  const validation = cleanValidation(input.validation);
  if (!validation.ok) return validation;
  if ((input.dataType === "single_select" || input.dataType === "multi_select") && !(options.options ?? []).length) {
    return { ok: false as const, error: "A select column needs at least one option." };
  }
  return withTenant(session, () => createFieldInner(session, { ...input, key, options: options.options ?? [], validation: validation.validation ?? {} }));
}

async function createFieldInner(
  session: Session,
  input: {
    key: string;
    label: string;
    dataType: string;
    sourceKind: string;
    description: string;
    datasetKey?: string;
    labelAr?: string;
    required?: boolean;
    options: string[];
    validation: FieldValidation;
    referenceDatasetKey?: string;
    defaultText?: string;
    permissions?: FieldPermissionInput[];
    importHeader?: string;
  },
) {
  const datasetKey = input.datasetKey || "sales_invoice";
  const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.key, datasetKey)).limit(1);
  if (!dataset) return { ok: false as const, error: "Dataset was not found." };
  if (input.sourceKind === "reference") {
    if (!input.referenceDatasetKey) return { ok: false as const, error: "Choose the dataset this column references." };
    const [target] = await currentDb().select().from(datasets).where(eq(datasets.key, input.referenceDatasetKey)).limit(1);
    if (!target) return { ok: false as const, error: "The referenced dataset does not exist." };
  }
  const headerError = input.importHeader !== undefined ? explicitHeaderError(input.key, input.importHeader) : "";
  if (headerError) return { ok: false as const, error: headerError };
  const existing = await currentDb()
    .select()
    .from(fields)
    .where(and(eq(fields.datasetId, dataset.id), eq(fields.key, input.key)))
    .limit(1);
  if (existing.length) return { ok: false as const, error: "That column key already exists." };
  const orders = await currentDb().select({ sortOrder: fields.sortOrder }).from(fields).where(eq(fields.datasetId, dataset.id));
  const [created] = await currentDb()
    .insert(fields)
    .values({
      datasetId: dataset.id,
      key: input.key,
      dataType: input.dataType,
      sourceKind: input.sourceKind,
      label: input.label.trim() || input.key,
      labelAr: input.labelAr?.trim() ?? "",
      description: input.description,
      sortOrder: Math.max(0, ...orders.map((item) => item.sortOrder)) + 10,
      required: input.required ?? false,
      readOnly: input.sourceKind === "imported" || input.sourceKind === "calculated",
      options: input.options,
      validation: input.validation,
      referenceDatasetKey: input.referenceDatasetKey,
      defaultText: input.defaultText?.trim() || null,
    })
    .returning();
  await replacePermissions(
    created.id,
    input.permissions ?? [{ roleCode: "owner", canRead: true, canWrite: input.sourceKind !== "imported" }],
  );
  await revise(session, created.id, "created", null, snapshot(created));
  if (input.importHeader !== undefined) {
    const mapped = await assignExplicitImportHeader(session, created, input.importHeader);
    if (!mapped.ok) return mapped;
  }
  return { ok: true as const, id: created.id };
}

const CALCULATED_OUTPUT_TYPES = ["integer", "decimal", "currency", "percentage", "text", "boolean"] as const;

export async function createCalculatedField(
  session: Session,
  input: {
    datasetKey: string;
    key: string;
    label: string;
    dataType: string;
    description: string;
    permissions?: FieldPermissionInput[];
  },
) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  if (!supportsCalculations(input.datasetKey)) {
    return { ok: false as const, error: "Calculated columns are not enabled for this dataset." };
  }
  const key = input.key.trim();
  if (!/^[a-z][a-z0-9_]*$/.test(key)) return { ok: false as const, error: "Column key must be a lowercase identifier." };
  if (!(CALCULATED_OUTPUT_TYPES as readonly string[]).includes(input.dataType)) {
    return { ok: false as const, error: "A calculated column uses a number, text, or yes/no result." };
  }
  return withTenant(session, () =>
    createFieldInner(session, {
      key,
      label: input.label,
      dataType: input.dataType,
      sourceKind: "calculated",
      description: input.description,
      datasetKey: input.datasetKey,
      required: false,
      options: [],
      validation: {},
      permissions: (input.permissions ?? [{ roleCode: "owner", canRead: true, canWrite: false }]).map((item) => ({
        ...item,
        canWrite: false,
      })),
    }),
  );
}

export async function updateFieldPresentation(session: Session, fieldId: string, input: FieldPresentationInput) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  const options = cleanOptions(input.options);
  if (!options.ok) return options;
  const validation = cleanValidation(input.validation);
  if (!validation.ok) return validation;
  return withTenant(session, () => updateFieldInner(session, fieldId, input, options.options, validation.validation));
}

async function updateFieldInner(
  session: Session,
  fieldId: string,
  input: FieldPresentationInput,
  options: string[] | undefined,
  validation: FieldValidation | undefined,
) {
  const [field] = await currentDb().select().from(fields).where(eq(fields.id, fieldId)).limit(1);
  if (!field) return { ok: false as const, error: "Column was not found." };
  if (input.importHeader !== undefined) {
    const mapped = await assignExplicitImportHeader(session, field, input.importHeader);
    if (!mapped.ok) return mapped;
  }
  if ((PROTECTED_FIELD_KEYS as readonly string[]).includes(field.key) || field.protected) {
    if (input.archived || input.hidden || input.required === false) {
      return { ok: false as const, error: "This identifier stays visible and required." };
    }
  }
  if (input.archived && !field.archived) {
    const usage = await fieldUsage(field.key);
    if (field.protected || isReferenced(usage)) {
      return { ok: false as const, error: `“${field.label}” is used by a formula, import profile, or system relationship. It was not archived.` };
    }
  }
  const nextOptions = options ?? field.options;
  if ((field.dataType === "single_select" || field.dataType === "multi_select") && nextOptions.length === 0) {
    return { ok: false as const, error: "A select column needs at least one option." };
  }
  const next = {
    label: input.label.trim() || field.label,
    labelAr: input.labelAr !== undefined ? input.labelAr.trim() : field.labelAr,
    description: input.description,
    sortOrder: input.sortOrder,
    hidden: input.hidden,
    required: input.required,
    archived: input.archived,
    archivedAt: input.archived ? field.archivedAt ?? new Date() : null,
    readOnly: input.readOnly ?? field.readOnly,
    defaultText: input.defaultText !== undefined ? input.defaultText : field.defaultText,
    validation: validation ?? field.validation,
    options: nextOptions,
    referenceDatasetKey: input.referenceDatasetKey !== undefined ? input.referenceDatasetKey : field.referenceDatasetKey,
  };
  await currentDb().update(fields).set(next).where(eq(fields.id, fieldId));
  if (input.permissions) await replacePermissions(fieldId, input.permissions);
  await revise(session, fieldId, input.archived && !field.archived ? "archived" : "updated", snapshot(field), next);
  return { ok: true as const };
}

export async function moveField(session: Session, fieldId: string, direction: "up" | "down") {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [field] = await currentDb().select().from(fields).where(eq(fields.id, fieldId)).limit(1);
    if (!field) return { ok: false as const, error: "Column was not found." };
    const siblings = await currentDb().select().from(fields).where(eq(fields.datasetId, field.datasetId)).orderBy(asc(fields.sortOrder));
    const index = siblings.findIndex((item) => item.id === field.id);
    const neighbor = siblings[direction === "up" ? index - 1 : index + 1];
    if (!neighbor) return { ok: true as const };
    await currentDb().update(fields).set({ sortOrder: neighbor.sortOrder }).where(eq(fields.id, field.id));
    await currentDb().update(fields).set({ sortOrder: field.sortOrder }).where(eq(fields.id, neighbor.id));
    await revise(session, field.id, "reordered", { sortOrder: field.sortOrder }, { sortOrder: neighbor.sortOrder });
    return { ok: true as const };
  });
}

export async function changeFieldDataType(
  session: Session,
  fieldId: string,
  nextType: string,
  options: { approvedMigration?: boolean } = {},
) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  if (!isFieldValueType(nextType) && nextType !== "calculated") return { ok: false as const, error: "That data type is not supported." };
  return withTenant(session, () => changeFieldDataTypeInner(session, fieldId, nextType, options.approvedMigration === true));
}

async function changeFieldDataTypeInner(session: Session, fieldId: string, nextType: string, approvedMigration: boolean) {
  const [field] = await currentDb().select().from(fields).where(eq(fields.id, fieldId)).limit(1);
  if (!field) return { ok: false as const, error: "Column was not found." };
  if (field.protected || (PROTECTED_FIELD_KEYS as readonly string[]).includes(field.key)) {
    return { ok: false as const, error: "This identifier cannot change type." };
  }
  if (!(FIELD_VALUE_TYPES as readonly string[]).includes(nextType)) {
    return { ok: false as const, error: "That data type is not supported." };
  }
  if (nextType === field.dataType) return { ok: true as const };
  const usage = await fieldUsage(field.key);
  if (isReferenced(usage)) return { ok: false as const, error: "A formula or import profile uses this column. Nothing was changed." };
  const kind = typeChangeKind(field.dataType, nextType);
  const samples = await storedRepresentations(field);
  if (samples.some((sample) => !valueFits(nextType, sample))) {
    return { ok: false as const, error: "Existing values do not fit the new type. Nothing was changed." };
  }
  if (kind === "incompatible" && !approvedMigration) {
    return { ok: false as const, error: "This type change needs an approved migration. Nothing was changed." };
  }
  if (kind === "safe") await migrateStoredValues(field.id, field.dataType, nextType);
  await currentDb().update(fields).set({ dataType: nextType }).where(eq(fields.id, fieldId));
  await revise(session, fieldId, "retyped", { dataType: field.dataType }, { dataType: nextType, approvedMigration });
  return { ok: true as const };
}

export async function deleteField(session: Session, fieldId: string) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [field] = await currentDb().select().from(fields).where(eq(fields.id, fieldId)).limit(1);
    if (!field) return { ok: false as const, error: "Column was not found." };
    const usage = await fieldUsage(field.key);
    if (field.protected || isReferenced(usage)) {
      return { ok: false as const, error: "This column is referenced. It was not deleted." };
    }
    return { ok: false as const, error: "Columns are archived so stored values stay. Nothing was deleted." };
  });
}

export function validateFieldValue(field: { dataType: string; required: boolean; options: string[]; validation: FieldValidation }, raw: string | null) {
  let value = raw === null ? "" : raw.trim();
  if (field.dataType === "percentage" && value) {
    const parsed = normalizePercentageInput(value);
    if (!parsed.ok) return parsed;
    value = parsed.points;
  }
  if (!value) {
    if (field.required) return { ok: false as const, error: "This column is required." };
    return { ok: true as const, empty: true as const };
  }
  if (!valueFits(field.dataType, value)) return { ok: false as const, error: "The value does not match the column type." };
  const rules = field.validation ?? {};
  if (rules.maxLength && value.length > rules.maxLength) return { ok: false as const, error: "The value is longer than this column allows." };
  if (rules.pattern && !new RegExp(rules.pattern).test(value)) return { ok: false as const, error: "The value does not match the column rule." };
  if ((field.dataType === "decimal" || field.dataType === "currency" || field.dataType === "percentage" || field.dataType === "integer") && rules.min && new Decimal(value).lt(rules.min)) {
    return { ok: false as const, error: "The value is below the minimum." };
  }
  if ((field.dataType === "decimal" || field.dataType === "currency" || field.dataType === "percentage" || field.dataType === "integer") && rules.max && new Decimal(value).gt(rules.max)) {
    return { ok: false as const, error: "The value is above the maximum." };
  }
  if (field.dataType === "single_select" && !field.options.includes(value)) return { ok: false as const, error: "Choose one of the listed options." };
  if (field.dataType === "multi_select") {
    const selected = value.split(",").map((item) => item.trim()).filter(Boolean);
    if (selected.some((item) => !field.options.includes(item))) return { ok: false as const, error: "Choose only listed options." };
  }
  return { ok: true as const, empty: false as const, value };
}

function typedAssignment(dataType: string, value: string) {
  const blank = {
    valueText: null,
    valueLongText: null,
    valueInteger: null,
    valueDecimal: null,
    valueBoolean: null,
    valueDate: null,
    valueTimestamp: null,
    valueOptions: null,
  };
  if (dataType === "text" || dataType === "reference") return { ...blank, valueText: value };
  if (dataType === "long_text") return { ...blank, valueLongText: value };
  if (dataType === "integer") return { ...blank, valueInteger: Number(value) };
  if (dataType === "decimal" || dataType === "currency" || dataType === "percentage") return { ...blank, valueDecimal: new Decimal(value).toFixed(4) };
  if (dataType === "boolean") return { ...blank, valueBoolean: value === "true" };
  if (dataType === "date") return { ...blank, valueDate: value };
  if (dataType === "datetime") return { ...blank, valueTimestamp: new Date(value) };
  if (dataType === "single_select") return { ...blank, valueText: value };
  if (dataType === "multi_select") return { ...blank, valueOptions: value.split(",").map((item) => item.trim()).filter(Boolean) };
  return blank;
}

export async function saveConfigurableValue(
  session: Session,
  fieldId: string,
  recordId: string,
  raw: string | null,
  options: { viaImport?: boolean; skipRecalc?: boolean; expectedVersion?: number } = {},
) {
  if (!session.organizationId) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [field] = await currentDb().select().from(fields).where(eq(fields.id, fieldId)).limit(1);
    if (!field || field.archived) return { ok: false as const, error: "Column was not found." };
    if (field.key in INVOICE_COLUMN) return { ok: false as const, error: "This ledger column stays on the invoice record." };
    if (field.sourceKind === "calculated" || (!options.viaImport && (field.readOnly || field.sourceKind === "imported"))) {
      return { ok: false as const, error: "This column cannot be edited here." };
    }
    const allowed = await roleCan(session, field.id, "write");
    if (!allowed) return { ok: false as const, error: "Forbidden" };
    const parsed = validateFieldValue(field, raw);
    if (!parsed.ok) return parsed;
    if (parsed.empty) {
      await currentDb().delete(fieldValues).where(and(eq(fieldValues.fieldId, field.id), eq(fieldValues.recordId, recordId)));
    } else {
      const assignment = typedAssignment(field.dataType, parsed.value);
      const [existing] = await currentDb()
        .select()
        .from(fieldValues)
        .where(and(eq(fieldValues.fieldId, field.id), eq(fieldValues.recordId, recordId)))
        .limit(1);
      if (existing) {
        if (!options.viaImport && (options.expectedVersion === undefined || options.expectedVersion !== existing.recordVersion)) {
          return { ok: false as const, conflict: true, error: "Someone else saved this field. Reload it, keep your notes, and apply the change again." };
        }
        await currentDb().update(fieldValues).set({ ...assignment, recordVersion: sql`${fieldValues.recordVersion} + 1` }).where(and(eq(fieldValues.id, existing.id), eq(fieldValues.recordVersion, options.viaImport ? existing.recordVersion : options.expectedVersion!)));
      } else await currentDb().insert(fieldValues).values({ fieldId: field.id, recordId, ...assignment });
    }
    if (!options.viaImport && !options.skipRecalc) await recalculateDependents(field.datasetId, [field.key], recordId);
    return { ok: true as const };
  });
}

async function recalculateDependents(datasetId: string, fieldKeys: string[], recordId?: string) {
  if (!fieldKeys.length) return;
  const used = await currentDb()
    .select({ fieldKey: formulaDependencies.fieldKey })
    .from(formulaDependencies)
    .innerJoin(formulaVersions, eq(formulaVersions.id, formulaDependencies.versionId))
    .innerJoin(formulas, and(eq(formulas.id, formulaVersions.formulaId), eq(formulas.publishedVersionId, formulaVersions.id)))
    .where(and(eq(formulas.datasetId, datasetId), inArray(formulaDependencies.fieldKey, fieldKeys)))
    .limit(1);
  if (!used.length) return;
  const [dataset] = await currentDb().select({ key: datasets.key }).from(datasets).where(eq(datasets.id, datasetId)).limit(1);
  if (!dataset) return;
  const { recalculateDataset } = await import("./invoices");
  await recalculateDataset(dataset.key, currentDb(), recordId ? { recordIds: [recordId], changedFields: fieldKeys } : undefined);
}

export async function writeCalculatedFieldValue(
  executor: ReturnType<typeof currentDb>,
  field: { id: string; key: string; dataType: string; sourceKind: string },
  recordId: string,
  raw: string | null,
) {
  if (field.sourceKind !== "calculated") return { ok: false as const, error: "Only a calculated column can store a calculated result." };
  if (field.key in INVOICE_COLUMN || field.key === "duplicate_count" || field.key === "calculated_gp" || field.key === "exception_status") {
    return { ok: false as const, error: "This result stays on the invoice calculation." };
  }
  const parsed = validateFieldValue({ ...field, required: false, options: [], validation: {} }, raw);
  if (!parsed.ok) return parsed;
  if (parsed.empty) {
    await executor.delete(fieldValues).where(and(eq(fieldValues.fieldId, field.id), eq(fieldValues.recordId, recordId)));
    return { ok: true as const };
  }
  const assignment = typedAssignment(field.dataType, parsed.value);
  const [existing] = await executor
    .select()
    .from(fieldValues)
    .where(and(eq(fieldValues.fieldId, field.id), eq(fieldValues.recordId, recordId)))
    .limit(1);
  if (existing) await executor.update(fieldValues).set(assignment).where(eq(fieldValues.id, existing.id));
  else await executor.insert(fieldValues).values({ fieldId: field.id, recordId, ...assignment });
  return { ok: true as const };
}

async function withoutConfidentialOutputs<T extends { fieldKey: string }>(columns: T[], catalog: CatalogField[], roles: string[]) {
  const outputs = columns.map((column) => column.fieldKey);
  if (!outputs.length) return columns;
  const dependencies = await currentDb()
    .select({ fieldKey: formulaDependencies.fieldKey, output: formulas.outputFieldKey })
    .from(formulaDependencies)
    .innerJoin(formulaVersions, eq(formulaVersions.id, formulaDependencies.versionId))
    .innerJoin(formulas, eq(formulas.id, formulaVersions.formulaId))
    .where(and(eq(formulaVersions.id, formulas.publishedVersionId), inArray(formulas.outputFieldKey, outputs)));
  const byKey = new Map(catalog.map((field) => [field.key, field]));
  const blocked = new Set<string>();
  for (const dependency of dependencies) {
    const input = byKey.get(dependency.fieldKey);
    if (!input) continue;
    const grants = input.permissions ?? [];
    const readable = grants.length === 0 || grants.some((grant) => roles.includes(grant.roleCode) && grant.canRead);
    if (!readable) blocked.add(dependency.output);
  }
  return columns.filter((column) => !blocked.has(column.fieldKey));
}

async function roleCan(session: Session, fieldId: string, mode: "read" | "write") {
  const rows = await currentDb().select().from(fieldPermissions).where(eq(fieldPermissions.fieldId, fieldId));
  if (rows.length === 0) return true;
  return rows.some((row) => session.roles.includes(row.roleCode) && (mode === "read" ? row.canRead : row.canWrite));
}

export async function canReadField(session: Session, fieldId: string) {
  return withTenant(session, async () => {
    const [field] = await currentDb().select().from(fields).where(eq(fields.id, fieldId)).limit(1);
    if (!field) return false;
    return roleCan(session, fieldId, "read");
  });
}

export async function readableFieldIds(session: Session, fieldIds: string[]) {
  return withTenant(session, async () => {
    const visible: string[] = [];
    for (const fieldId of fieldIds) {
      if (await roleCan(session, fieldId, "read")) visible.push(fieldId);
    }
    return visible;
  });
}

export async function columnConfiguration(session: Session, datasetKey: string) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const datasetRows = await currentDb().select().from(datasets).orderBy(asc(datasets.name));
    const [dataset] = datasetRows.filter((item) => item.key === datasetKey);
    const chosen = dataset ?? datasetRows[0];
    if (!chosen) return { ok: true as const, datasets: [], fields: [], permissions: [], revisions: [] };
    const fieldRows = await currentDb().select().from(fields).where(eq(fields.datasetId, chosen.id)).orderBy(asc(fields.sortOrder));
    const permissions = fieldRows.length
      ? await currentDb().select().from(fieldPermissions)
      : [];
    const revisions = fieldRows.length ? await currentDb().select().from(fieldRevisions).orderBy(asc(fieldRevisions.createdAt)) : [];
    return { ok: true as const, datasets: datasetRows, dataset: chosen, fields: fieldRows, permissions, revisions };
  });
}

function explicitHeaderError(fieldKey: string, header: string) {
  const sourceHeader = header.trim();
  if (RESERVED_FIELD_KEYS.has(fieldKey)) {
    return sourceHeader ? "This column keeps its original spreadsheet header." : "";
  }
  if (sourceHeader && RESERVED_SOURCE_HEADERS.has(sourceHeader)) {
    return "That header already belongs to the invoice import. Choose a different header.";
  }
  return "";
}

async function assignExplicitImportHeader(session: Session, field: { key: string; datasetId: string }, header: string) {
  const problem = explicitHeaderError(field.key, header);
  if (problem) return { ok: false as const, error: problem };
  if (RESERVED_FIELD_KEYS.has(field.key)) return { ok: true as const };
  const sourceHeader = header.trim();
  await currentDb()
    .delete(importFieldMappings)
    .where(
      and(
        eq(importFieldMappings.datasetId, field.datasetId),
        eq(importFieldMappings.canonicalFieldKey, field.key),
        eq(importFieldMappings.sourceWorkbook, "explicit"),
      ),
    );
  if (!sourceHeader || !session.organizationId) return { ok: true as const };
  await currentDb().insert(importFieldMappings).values({
    organizationId: session.organizationId,
    datasetId: field.datasetId,
    canonicalFieldKey: field.key,
    sourceHeader,
    sourceColumn: sourceHeader,
    sourceWorkbook: "explicit",
    sourceSheet: "explicit import profile",
  });
  return { ok: true as const };
}

function rawStored(row: typeof fieldValues.$inferSelect) {
  return (
    row.valueText ??
    row.valueLongText ??
    (row.valueInteger !== null ? String(row.valueInteger) : null) ??
    row.valueDecimal ??
    (row.valueBoolean === null ? null : row.valueBoolean ? "true" : "false") ??
    row.valueDate ??
    (row.valueTimestamp ? row.valueTimestamp.toISOString() : null) ??
    (row.valueOptions ? row.valueOptions.join(",") : null)
  );
}

export async function loadOperationalInvoiceColumns(session: Session, recordIds: string[], options?: { arabic?: boolean }) {
  const empty = { columns: [] as ReturnType<typeof presentOperationalColumns>, values: {} as Record<string, Record<string, string>>, versions: {} as Record<string, Record<string, number>> };
  if (!session.organizationId) return empty;
  return withTenant(session, async () => {
    const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.key, "sales_invoice")).limit(1);
    if (!dataset) return empty;
    const fieldRows = await currentDb().select().from(fields).where(eq(fields.datasetId, dataset.id));
    const ids = fieldRows.map((field) => field.id);
    const permissions = ids.length ? await currentDb().select().from(fieldPermissions).where(inArray(fieldPermissions.fieldId, ids)) : [];
    const catalog: CatalogField[] = fieldRows.map((field) => ({
      id: field.id,
      key: field.key,
      label: field.label,
      labelAr: field.labelAr,
      sourceKind: field.sourceKind,
      dataType: field.dataType,
      sortOrder: field.sortOrder,
      hidden: field.hidden,
      archived: field.archived,
      readOnly: field.readOnly,
      required: field.required,
      options: field.options ?? [],
      defaultText: field.defaultText,
      permissions: permissions
        .filter((item) => item.fieldId === field.id)
        .map((item) => ({ roleCode: item.roleCode, canRead: item.canRead, canWrite: item.canWrite })),
    }));
    const columns = await withoutConfidentialOutputs(presentOperationalColumns(catalog, session.roles, options), catalog, session.roles);
    const valueIds = columns.filter((column) => column.storage === "value").map((column) => column.id);
    const values: Record<string, Record<string, string>> = {};
    const versions: Record<string, Record<string, number>> = {};
    for (const id of recordIds) {
      values[id] = {};
      versions[id] = {};
    }
    if (valueIds.length && recordIds.length) {
      const stored = await currentDb()
        .select()
        .from(fieldValues)
        .where(and(inArray(fieldValues.fieldId, valueIds), inArray(fieldValues.recordId, recordIds)));
      for (const row of stored) {
        const column = columns.find((item) => item.id === row.fieldId);
        if (!column || !values[row.recordId]) continue;
        values[row.recordId][column.fieldKey] = editableFieldText(column.dataType, rawStored(row));
        versions[row.recordId][row.fieldId] = row.recordVersion;
      }
    }
    return { columns, values, versions };
  });
}

export async function saveInvoiceFieldValues(session: Session, invoiceId: string, entries: { fieldId: string; raw: string; expectedVersion?: number }[]) {
  if (!session.organizationId) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [invoice] = await currentDb().select({ id: salesInvoices.id }).from(salesInvoices).where(eq(salesInvoices.id, invoiceId)).limit(1);
    if (!invoice) return { ok: false as const, error: "Invoice was not found." };
    for (const entry of entries) {
      const [field] = await currentDb().select().from(fields).where(eq(fields.id, entry.fieldId)).limit(1);
      if (!field || field.archived) return { ok: false as const, error: "Column was not found." };
      if (field.key in INVOICE_COLUMN) return { ok: false as const, error: "This ledger column stays on the invoice record." };
      const allowed = await roleCan(session, field.id, "write");
      if (!allowed) return { ok: false as const, error: "Forbidden" };
      const parsed = validateFieldValue(field, entry.raw);
      if (!parsed.ok) return parsed;
    }
    const keys: string[] = [];
    let datasetId = "";
    for (const entry of entries) {
      const [field] = await currentDb().select().from(fields).where(eq(fields.id, entry.fieldId)).limit(1);
      if (!field) continue;
      datasetId = field.datasetId;
      keys.push(field.key);
      const saved = await saveConfigurableValue(session, entry.fieldId, invoiceId, entry.raw, { skipRecalc: true, expectedVersion: entry.expectedVersion });
      if (!saved.ok) return saved;
    }
    if (datasetId) await recalculateDependents(datasetId, keys, invoiceId);
    return { ok: true as const };
  });
}

export async function inspectField(session: Session, fieldId: string) {
  if (!canManageStudio(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [field] = await currentDb().select().from(fields).where(eq(fields.id, fieldId)).limit(1);
    if (!field) return { ok: false as const, error: "Column was not found." };
    const usage = await fieldUsage(field.key);
    const revisions = await currentDb().select().from(fieldRevisions).where(eq(fieldRevisions.fieldId, field.id));
    return { ok: true as const, field, usage, revisions };
  });
}
