import { and, eq, isNull, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { customerActivities, customers } from "../db/schema";
import { noteChange } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";

/** Tables whose customer_id moves to the survivor. sales_invoices is left alone: finance owns it, and the profile reads merged sources. */
const CHILD_TABLES = [
  "contacts", "conversations", "communication_identities", "customer_activities", "customer_external_refs", "document_references",
  "external_order_refs", "follow_ups", "internal_notes", "leads", "operational_evidence", "tasks", "tickets", "whatsapp_order_requests",
] as const;

function canMerge(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "crm.customers", "tenant") && hasGrant(session, "crm.customers", "write");
}

/** Pairs of active customers sharing a normalized phone, a normalized email, or a name. Organization-wide, so tenant grant only. */
export async function duplicateCandidates(session: Session, limit = 100) {
  if (!canMerge(session)) return [];
  return withTenant(session, async () => {
    const rows = await currentDb().execute<{ a_id: string; a_name: string; a_version: number; b_id: string; b_name: string; b_version: number; reason: "phone" | "email" | "name" }>(sql`
      select a.id as a_id, a.display_name as a_name, a.record_version as a_version, b.id as b_id, b.display_name as b_name, b.record_version as b_version,
        case when a.phone_normalized = b.phone_normalized then 'phone'
             when a.email_normalized = b.email_normalized then 'email'
             else 'name' end as reason
      from customers a
      join customers b on a.id < b.id and b.archived_at is null and (
        a.phone_normalized = b.phone_normalized or a.email_normalized = b.email_normalized or lower(btrim(a.display_name)) = lower(btrim(b.display_name)))
      where a.archived_at is null
      order by reason, a.display_name
      limit ${limit}`);
    return rows.map((row) => ({ a: { id: row.a_id, name: row.a_name, version: row.a_version }, b: { id: row.b_id, name: row.b_name, version: row.b_version }, reason: row.reason }));
  });
}

/**
 * Moves every record of `mergedId` to `survivorId`, then archives the merged customer with merged_into_id.
 * Both record versions must match so neither side changed during review. One transaction (withTenant).
 */
export async function mergeCustomers(session: Session, input: { survivorId: string; mergedId: string; survivorVersion: number; mergedVersion: number }) {
  if (!canMerge(session)) return { ok: false as const, error: "Forbidden" };
  if (input.survivorId === input.mergedId) return { ok: false as const, error: "Choose two different customers." };
  return withTenant(session, async () => {
    const db = currentDb();
    const pair = await db.select().from(customers).where(and(sql`${customers.id} in (${input.survivorId}, ${input.mergedId})`, isNull(customers.archivedAt))).for("update");
    const survivor = pair.find((row) => row.id === input.survivorId);
    const merged = pair.find((row) => row.id === input.mergedId);
    if (!survivor || !merged) return { ok: false as const, error: "Both customers must exist and be active." };
    if (survivor.recordVersion !== input.survivorVersion || merged.recordVersion !== input.mergedVersion) {
      return { ok: false as const, conflict: true, error: "One of the customers changed while you were reviewing. Refresh and try again." };
    }
    for (const table of CHILD_TABLES) {
      await db.execute(sql`update ${sql.identifier(table)} set customer_id = ${survivor.id} where customer_id = ${merged.id}`);
    }
    // The survivor keeps its own default address; group memberships are unioned.
    await db.execute(sql`update customer_addresses set is_default = false where customer_id = ${merged.id}
      and exists (select 1 from customer_addresses s where s.customer_id = ${survivor.id} and s.is_default and s.archived_at is null)`);
    await db.execute(sql`update customer_addresses set customer_id = ${survivor.id} where customer_id = ${merged.id}`);
    await db.execute(sql`insert into customer_group_members (customer_id, group_id)
      select ${survivor.id}, group_id from customer_group_members where customer_id = ${merged.id} on conflict do nothing`);
    await db.execute(sql`delete from customer_group_members where customer_id = ${merged.id}`);
    await db.update(customers).set({ mergedIntoId: survivor.id, archivedAt: new Date(), updatedAt: new Date(), recordVersion: sql`${customers.recordVersion} + 1` }).where(eq(customers.id, merged.id));
    const [bumped] = await db.update(customers).set({ updatedAt: new Date(), recordVersion: sql`${customers.recordVersion} + 1` }).where(eq(customers.id, survivor.id)).returning({ version: customers.recordVersion });
    await db.insert(customerActivities).values([
      { customerId: survivor.id, kind: "system", eventType: "customer.merged", body: `Merged ${merged.displayName} (${merged.id}) into this customer.`, actorId: session.userId },
      { customerId: merged.id, kind: "system", eventType: "customer.merged_away", body: `Merged into ${survivor.displayName} (${survivor.id}).`, actorId: session.userId },
    ]);
    await noteChange("customer", survivor.id, "merged", bumped.version);
    return { ok: true as const, id: survivor.id };
  });
}
