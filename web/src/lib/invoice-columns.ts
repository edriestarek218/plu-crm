export type InvoiceColumnKey =
  | "department"
  | "invoiceNumber"
  | "leadId"
  | "orderDate"
  | "subtotal"
  | "totalDiscount"
  | "deliveryCustomerCharge"
  | "amount"
  | "materialPackagingCost"
  | "osossProvisionalNetProfit"
  | "osossCustomerId"
  | "duplicateCount"
  | "calculatedGp"
  | "exceptionStatus"
  | "actualDeliveryExpense"
  | "otherDirectExpenses";

const FIELD_KEY_TO_COLUMN: Record<string, InvoiceColumnKey> = {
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
  duplicate_count: "duplicateCount",
  calculated_gp: "calculatedGp",
  exception_status: "exceptionStatus",
  actual_delivery_expense: "actualDeliveryExpense",
  other_direct_expenses: "otherDirectExpenses",
};

const LEDGER_MANUAL = new Set(["actual_delivery_expense", "other_direct_expenses"]);

export type ColumnKind = "imported" | "calculated" | "manual" | "reference" | "context";

export type CatalogField = {
  id: string;
  key: string;
  label: string;
  labelAr?: string;
  sourceKind: string;
  dataType: string;
  sortOrder: number;
  hidden: boolean;
  archived: boolean;
  readOnly?: boolean;
  required?: boolean;
  options?: string[];
  defaultText?: string | null;
  permissions?: { roleCode: string; canRead: boolean; canWrite: boolean }[];
};

export type PresentedColumn = {
  id: string;
  key: string;
  fieldKey: string;
  label: string;
  kind: ColumnKind;
  numeric: boolean;
  dataType: string;
  storage: "ledger" | "value";
  editable: boolean;
  options: string[];
  required: boolean;
  readOnly: boolean;
  defaultText: string;
};

export function ledgerAccessor(fieldKey: string) {
  return FIELD_KEY_TO_COLUMN[fieldKey] ?? null;
}

function columnKind(sourceKind: string): ColumnKind {
  if (sourceKind === "calculated" || sourceKind === "manual" || sourceKind === "reference" || sourceKind === "context") return sourceKind;
  return "imported";
}

function roleGrant(field: CatalogField, roles: string[], mode: "canRead" | "canWrite") {
  const grants = field.permissions ?? [];
  if (grants.length === 0) return true;
  return grants.some((grant) => roles.includes(grant.roleCode) && grant[mode]);
}

export function presentOperationalColumns(fields: CatalogField[], roles: string[], options?: { arabic?: boolean }): PresentedColumn[] {
  return fields
    .filter((field) => !field.hidden && !field.archived && roleGrant(field, roles, "canRead"))
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((field) => {
      const accessor = ledgerAccessor(field.key);
      const kind = columnKind(field.sourceKind);
      const write = roleGrant(field, roles, "canWrite");
      const editable = field.sourceKind === "manual" && !field.readOnly && write && (accessor === null || LEDGER_MANUAL.has(field.key));
      return {
        id: field.id,
        key: accessor ?? field.key,
        fieldKey: field.key,
        label: options?.arabic && field.labelAr ? field.labelAr : field.label,
        kind,
        numeric: ["decimal", "integer", "currency", "percentage"].includes(field.dataType),
        dataType: field.dataType,
        storage: accessor ? "ledger" : "value",
        editable,
        options: field.options ?? [],
        required: field.required ?? false,
        readOnly: field.readOnly ?? false,
        defaultText: field.defaultText ?? "",
      };
    });
}
