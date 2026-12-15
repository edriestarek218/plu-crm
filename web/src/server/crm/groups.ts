import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { customerGroupMembers, customerGroups } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { customerInScope } from "./addresses";

export async function listGroups(session: Session) {
  if (!session.organizationId || !hasGrant(session, "crm.customers", "read")) return [];
  return withTenant(session, () => currentDb().select().from(customerGroups).where(isNull(customerGroups.archivedAt)).orderBy(asc(customerGroups.name)));
}

/** Defining groups is organization-wide, so it needs the tenant-wide customer grant. */
export async function saveGroup(session: Session, input: { id?: string; key: string; name: string; archived?: boolean }) {
  if (!session.organizationId || !hasGrant(session, "crm.customers", "tenant")) return { ok: false as const, error: "Forbidden" };
  const key = input.key.trim().toLowerCase();
  const name = input.name.trim();
  if (!/^[a-z0-9_-]{2,40}$/.test(key) || !name) return { ok: false as const, error: "Enter a name and a key of 2 to 40 lowercase letters, digits, - or _." };
  return withTenant(session, async () => {
    const archivedAt = input.archived ? new Date() : null;
    if (input.id) {
      const [updated] = await currentDb().update(customerGroups).set({ key, name, archivedAt }).where(eq(customerGroups.id, input.id)).returning({ id: customerGroups.id });
      return updated ? { ok: true as const, id: updated.id } : { ok: false as const, error: "The group was not found." };
    }
    const [created] = await currentDb().insert(customerGroups).values({ key, name }).onConflictDoNothing().returning({ id: customerGroups.id });
    return created ? { ok: true as const, id: created.id } : { ok: false as const, error: "A group with that key already exists." };
  });
}

/** Replaces the customer's group memberships. */
export async function setCustomerGroups(session: Session, customerId: string, groupIds: string[]) {
  if (!session.organizationId || !hasGrant(session, "crm.customers", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    if (!(await customerInScope(session, customerId))) return { ok: false as const, error: "Forbidden" };
    const wanted = [...new Set(groupIds)];
    const valid = wanted.length
      ? await currentDb().select({ id: customerGroups.id }).from(customerGroups).where(and(inArray(customerGroups.id, wanted), isNull(customerGroups.archivedAt)))
      : [];
    if (valid.length !== wanted.length) return { ok: false as const, error: "A selected group was not found." };
    await currentDb().delete(customerGroupMembers).where(eq(customerGroupMembers.customerId, customerId));
    if (valid.length) await currentDb().insert(customerGroupMembers).values(valid.map((group) => ({ customerId, groupId: group.id })));
    return { ok: true as const };
  });
}
