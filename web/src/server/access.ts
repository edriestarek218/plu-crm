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

export function hasGrant(session: Session, resource: string, action: string) {
  return session.grants.includes(grantKey(resource, action));
}

export function canSeeFinance(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "finance.invoices", "read");
}

export function isOwner(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "studio", "write") && hasGrant(session, "formula", "publish");
}

export function isPlatformAdmin(session: Session) {
  return session.roles.includes("platform_administrator") && !session.organizationId;
}

export function assertFinance(session: Session) {
  if (!canSeeFinance(session)) throw new AccessError();
}

export function assertOwner(session: Session) {
  if (!isOwner(session)) throw new AccessError();
}
