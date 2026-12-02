/** Original sales-invoice workbook headers. Configurable columns must not reuse these. */
export const HEADER_TO_FIELD = {
  "Invoice Number": "invoiceNumber",
  "Lead ID": "leadId",
  "Order Date": "orderDate",
  subtotal: "subtotal",
  total_discount: "totalDiscount",
  "delivery_cost (customer charge)": "deliveryCustomerCharge",
  amount: "amount",
  "total_cost (materials + packaging)": "materialPackagingCost",
  "net_profit (Ososs provisional)": "osossProvisionalNetProfit",
  "Ossos Customer ID": "osossCustomerId",
  "Actual delivery expense": "actualDeliveryExpense",
  "Other direct expenses": "otherDirectExpenses",
} as const;

export const REQUIRED_HEADERS = [
  "Invoice Number",
  "Lead ID",
  "Order Date",
  "subtotal",
  "total_discount",
  "delivery_cost (customer charge)",
  "amount",
  "total_cost (materials + packaging)",
  "net_profit (Ososs provisional)",
  "Ossos Customer ID",
] as const;

export const CALCULATED_SOURCE_HEADERS = [
  "Duplicate count (Auto)",
  "Calculated GP (Auto)",
  "Exception / Review (Auto)",
] as const;

export const RESERVED_SOURCE_HEADERS = new Set<string>([
  ...Object.keys(HEADER_TO_FIELD),
  ...CALCULATED_SOURCE_HEADERS,
]);

export const RESERVED_FIELD_KEYS = new Set<string>([
  "department",
  "invoice_number",
  "lead_id",
  "order_date",
  "subtotal",
  "total_discount",
  "delivery_customer_charge",
  "amount",
  "material_packaging_cost",
  "ososs_provisional_net_profit",
  "ososs_customer_id",
  "duplicate_count",
  "calculated_gp",
  "exception_status",
  "actual_delivery_expense",
  "other_direct_expenses",
]);
