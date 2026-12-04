export type DatasetCapabilities = {
  customFields: boolean;
  calculations: boolean;
  import: boolean;
  export: boolean;
  operationalEdit: boolean;
};

/** Known datasets declare what they support. An unknown dataset may still be calculated, which keeps isolated formula tests working. */
const CAPABILITIES: Record<string, DatasetCapabilities> = {
  sales_invoice: { customFields: true, calculations: true, import: true, export: true, operationalEdit: true },
  chocolate_sales_line: { customFields: true, calculations: false, import: true, export: true, operationalEdit: false },
  expected_invoice: { customFields: false, calculations: false, import: true, export: true, operationalEdit: true },
  customer: { customFields: true, calculations: false, import: true, export: true, operationalEdit: true },
  contact: { customFields: true, calculations: false, import: true, export: true, operationalEdit: true },
  lead: { customFields: true, calculations: false, import: true, export: true, operationalEdit: true },
  task: { customFields: true, calculations: false, import: true, export: true, operationalEdit: true },
  follow_up: { customFields: true, calculations: false, import: true, export: true, operationalEdit: true },
  conversation: { customFields: true, calculations: false, import: true, export: true, operationalEdit: true },
  message: { customFields: false, calculations: false, import: true, export: true, operationalEdit: true },
  ticket: { customFields: true, calculations: false, import: true, export: true, operationalEdit: true },
  external_order_ref: { customFields: false, calculations: false, import: true, export: true, operationalEdit: true },
};

const UNSUPPORTED: DatasetCapabilities = {
  customFields: true,
  calculations: true,
  import: false,
  export: false,
  operationalEdit: false,
};

export function datasetCapabilities(key: string) {
  return CAPABILITIES[key] ?? UNSUPPORTED;
}

export function supportsCalculations(key: string) {
  return datasetCapabilities(key).calculations;
}

export function importableDatasetKeys() {
  return Object.entries(CAPABILITIES).filter(([, caps]) => caps.import).map(([key]) => key);
}
