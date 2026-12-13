export const FIELD_VALUE_TYPES = [
  "text",
  "long_text",
  "integer",
  "decimal",
  "currency",
  "percentage",
  "boolean",
  "date",
  "datetime",
  "single_select",
  "multi_select",
  "reference",
] as const;

export type FieldValueType = (typeof FIELD_VALUE_TYPES)[number];

export const CONFIGURABLE_SOURCE_KINDS = ["manual", "imported", "reference"] as const;

export const ROLE_CODES = ["owner", "finance", "sales", "marketing", "manager", "customer_support", "employee", "sales_manager", "operations_manager", "operations_member"] as const;

export const PROTECTED_FIELD_KEYS = ["invoice_number", "department"] as const;

export function isFieldValueType(value: string): value is FieldValueType {
  return (FIELD_VALUE_TYPES as readonly string[]).includes(value);
}

export function fieldTypeLabel(type: string) {
  const labels: Record<string, string> = {
    text: "Text",
    long_text: "Long text",
    integer: "Integer",
    decimal: "Decimal",
    currency: "Currency",
    percentage: "Percentage",
    boolean: "Boolean",
    date: "Date",
    datetime: "Date and time",
    single_select: "Single select",
    multi_select: "Multi-select",
    reference: "Reference",
    calculated: "Calculated",
  };
  return labels[type] ?? type;
}
