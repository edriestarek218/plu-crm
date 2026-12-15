import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { customerAddresses, customers } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { customerVisibility } from "./customers";

/** True when the customer exists and is inside the caller's record scope. Runs inside withTenant. */
export async function customerInScope(session: Session, customerId: string) {
  const [row] = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), await customerVisibility(session))).limit(1);
  return Boolean(row);
}

export async function listAddresses(session: Session, customerId: string) {
  if (!session.organizationId || !hasGrant(session, "crm.customers", "read")) return [];
  return withTenant(session, async () => {
    if (!(await customerInScope(session, customerId))) return [];
    return currentDb().select().from(customerAddresses)
      .where(and(eq(customerAddresses.customerId, customerId), isNull(customerAddresses.archivedAt)))
      .orderBy(desc(customerAddresses.isDefault), asc(customerAddresses.label), asc(customerAddresses.createdAt));
  });
}

export type AddressInput = { id?: string; customerId: string; label?: string; line1: string; area?: string; city?: string; governorate?: string; isDefault?: boolean };

export async function saveAddress(session: Session, input: AddressInput) {
  if (!session.organizationId || !hasGrant(session, "crm.customers", "write")) return { ok: false as const, error: "Forbidden" };
  const line1 = input.line1.trim();
  if (!line1) return { ok: false as const, error: "Enter the street address." };
  return withTenant(session, async () => {
    if (!(await customerInScope(session, input.customerId))) return { ok: false as const, error: "Forbidden" };
    const values = {
      label: input.label?.trim() ?? "",
      line1,
      area: input.area?.trim() ?? "",
      city: input.city?.trim() ?? "",
      governorate: input.governorate?.trim() ?? "",
      isDefault: Boolean(input.isDefault),
      updatedAt: new Date(),
    };
    // Clear the old default first: a partial unique index allows only one.
    if (values.isDefault) {
      await currentDb().update(customerAddresses).set({ isDefault: false, updatedAt: new Date() })
        .where(and(eq(customerAddresses.customerId, input.customerId), eq(customerAddresses.isDefault, true)));
    }
    if (input.id) {
      const [updated] = await currentDb().update(customerAddresses).set(values)
        .where(and(eq(customerAddresses.id, input.id), eq(customerAddresses.customerId, input.customerId), isNull(customerAddresses.archivedAt))).returning({ id: customerAddresses.id });
      return updated ? { ok: true as const, id: updated.id } : { ok: false as const, error: "The address was not found." };
    }
    const [created] = await currentDb().insert(customerAddresses).values({ ...values, customerId: input.customerId, createdBy: session.userId }).returning({ id: customerAddresses.id });
    return { ok: true as const, id: created.id };
  });
}

export async function archiveAddress(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "crm.customers", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [address] = await currentDb().select().from(customerAddresses).where(and(eq(customerAddresses.id, id), isNull(customerAddresses.archivedAt))).limit(1);
    if (!address || !(await customerInScope(session, address.customerId))) return { ok: false as const, error: "Forbidden" };
    await currentDb().update(customerAddresses).set({ archivedAt: new Date(), isDefault: false, updatedAt: new Date() }).where(eq(customerAddresses.id, id));
    return { ok: true as const };
  });
}
