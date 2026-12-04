export type DatasetContract = {
  key: string;
  label: string;
  enabled: boolean;
  identity: string[];
  identitySets?: string[][];
};

/** Future datasets are registered here and are not offered as working imports. */
export const DATASET_CONTRACTS: DatasetContract[] = [
  { key: "sales_invoice", label: "Sales invoices", enabled: true, identity: ["department", "invoice_number"] },
  { key: "chocolate_sales_line", label: "Chocolate sales lines", enabled: true, identity: ["department", "invoice_number", "external_line_key"] },
  { key: "expected_invoice", label: "Expected invoices", enabled: true, identity: ["department", "expected_reference"] },
  { key: "customer", label: "Customers", enabled: true, identity: ["id"], identitySets: [["id"], ["external_source", "external_id"]] },
  { key: "contact", label: "Contacts", enabled: true, identity: ["id"], identitySets: [["id"], ["customer_id", "email"], ["customer_id", "phone"]] },
  { key: "lead", label: "Leads", enabled: true, identity: ["imported_lead_id"], identitySets: [["id"], ["business_number"], ["imported_lead_id"]] },
  { key: "task", label: "Tasks", enabled: true, identity: ["id"], identitySets: [["id"]] },
  { key: "follow_up", label: "Follow-ups", enabled: true, identity: ["id"], identitySets: [["id"]] },
  { key: "conversation", label: "Conversations", enabled: true, identity: ["id"], identitySets: [["id"], ["business_number"]] },
  { key: "message", label: "Recorded messages", enabled: true, identity: ["external_ref"], identitySets: [["id"], ["external_ref"]] },
  { key: "ticket", label: "Tickets", enabled: true, identity: ["id"], identitySets: [["id"], ["ticket_number"]] },
  { key: "external_order_ref", label: "External order references", enabled: true, identity: ["source_system", "external_order_id"] },
  { key: "external_order", label: "External orders", enabled: false, identity: [] },
  { key: "external_invoice", label: "External invoices", enabled: false, identity: [] },
  { key: "invoice_line", label: "Invoice line items", enabled: false, identity: [] },
  { key: "product", label: "Products and services", enabled: false, identity: [] },
  { key: "direct_cost", label: "Direct costs", enabled: false, identity: [] },
  { key: "employee", label: "Employees", enabled: false, identity: [] },
  { key: "marketing_record", label: "Marketing records", enabled: false, identity: [] },
  { key: "partner", label: "Partners", enabled: false, identity: [] },
  { key: "kpi_result", label: "KPI results", enabled: false, identity: [] },
  { key: "monthly_result", label: "Historical monthly results", enabled: false, identity: [] },
  { key: "conversation_history", label: "Legacy conversation bundle", enabled: false, identity: [] },
];

export function datasetContract(key: string) {
  return DATASET_CONTRACTS.find((contract) => contract.key === key);
}

export const EXCHANGE_FILE_BYTES = 5_000_000;
export const EXCHANGE_ROW_LIMIT = 20_000;
export const EXCHANGE_COLUMN_LIMIT = 80;
export const CLEAR_TOKEN = "(clear)";
