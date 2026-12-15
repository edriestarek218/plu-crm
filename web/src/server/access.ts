import { grantKey } from "./permissions";

export type Session = {
  userId: string;
  email: string;
  name: string;
  roles: string[];
  organizationId: string | null;
  organizationName: string | null;
  synthetic: boolean;
  grants: string[];
  sessionId?: string;
  mustChangePassword?: boolean;
};

export class AccessError extends Error {
  constructor() {
    super("Forbidden");
    this.name = "AccessError";
  }
}

export const TECHNICAL_ROLE = "scortech_technical";

export function technicalResource(resource: string) {
  return ["studio", "formula", "finance.calculations"].includes(resource);
}

export function hasGrant(session: Session, resource: string, action: string) {
  // A temporary password must be changed first; the layout redirect alone does not cover server actions and API routes.
  if (session.mustChangePassword) return false;
  if (technicalResource(resource) !== session.roles.includes(TECHNICAL_ROLE)) return false;
  return session.grants.includes(grantKey(resource, action));
}

const CONFIDENTIAL_COST_FIELDS = new Set([
  "material_packaging_cost",
  "actual_delivery_expense",
  "other_direct_expenses",
  "ososs_provisional_net_profit",
  "imported_provisional_net",
]);

export function canSeeFinance(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "finance.invoices", "read");
}

export function canSeeOwnerPayroll(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "owner.payroll", "read");
}

export function canSeeOwnerMonthEnd(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "owner.month_end", "read");
}

export function omitConfidentialFinanceColumns<T extends { fieldKey: string }>(session: Session, columns: T[]) {
  const seeCosts = hasGrant(session, "finance.costs", "read");
  const seeGrossProfit = hasGrant(session, "finance.gross_profit", "read");
  return columns.filter((column) => {
    if (!seeCosts && CONFIDENTIAL_COST_FIELDS.has(column.fieldKey)) return false;
    if (!seeGrossProfit && column.fieldKey === "calculated_gp") return false;
    return true;
  });
}

export function canManageStudio(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "studio", "write") && hasGrant(session, "formula", "publish");
}

export function isPlatformAdmin(session: Session) {
  return session.roles.includes("platform_administrator") && !session.organizationId;
}

export function assertFinance(session: Session) {
  if (!canSeeFinance(session)) throw new AccessError();
}

export function assertStudioAccess(session: Session) {
  if (!canManageStudio(session)) throw new AccessError();
}
