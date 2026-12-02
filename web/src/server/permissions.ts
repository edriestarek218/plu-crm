export const ROLE_CODES = [
  "owner",
  "finance",
  "sales",
  "marketing",
  "manager",
  "customer_support",
  "employee",
  "platform_administrator",
] as const;

export type RoleCode = (typeof ROLE_CODES)[number];

/** Tenant grants. owner.payroll is intentionally absent. */
export const TENANT_GRANTS: Record<Exclude<RoleCode, "platform_administrator">, Array<[string, string]>> = {
  owner: [
    ["dashboard", "read"],
    ["finance.invoices", "read"],
    ["finance.invoices", "write"],
    ["finance.invoices", "export"],
    ["studio", "read"],
    ["studio", "write"],
    ["import", "commit"],
    ["formula", "publish"],
  ],
  finance: [
    ["dashboard", "read"],
    ["finance.invoices", "read"],
    ["finance.invoices", "write"],
    ["finance.invoices", "export"],
    ["import", "commit"],
  ],
  sales: [["dashboard", "read"]],
  marketing: [["dashboard", "read"]],
  manager: [["dashboard", "read"]],
  customer_support: [["dashboard", "read"]],
  employee: [["dashboard", "read"]],
};

export const PLATFORM_GRANTS: Array<[string, string]> = [["platform.dashboard", "read"]];

export function grantKey(resource: string, action: string) {
  return `${resource}:${action}`;
}
