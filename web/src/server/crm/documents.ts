import { and, eq } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { customers, documentReferences, leads, salesInvoices } from "../db/schema";
import { customerVisibility } from "./customers";
import { leadVisible } from "./leads";
import { currentDb, withTenant } from "../tenant";

export async function linkDocument(session: Session, input: { customerId?: string; leadId?: string; sourceLabel: string; documentType: string; externalId: string; invoiceId?: string; referenceDate?: string; importedValue?: string; provenance?: string }) {
  if (!session.organizationId || !hasGrant(session, "crm.leads", "write") && !hasGrant(session, "crm.customers", "write")) return { ok: false as const, error: "Forbidden" };
  if (!input.sourceLabel.trim() || !input.documentType.trim() || !input.externalId.trim()) return { ok: false as const, error: "Source, document type, and identifier are required." };
  if (!input.customerId && !input.leadId) return { ok: false as const, error: "Link the document to a customer or a lead." };
  return withTenant(session, async () => {
    let customerId = input.customerId || null;
    let departmentId: string | null = null;
    if (input.leadId) {
      const [lead] = await currentDb().select().from(leads).where(and(eq(leads.id, input.leadId), await leadVisible(session))).limit(1);
      if (!lead) return { ok: false as const, error: "The lead was not found." };
      if (customerId && customerId !== lead.customerId) return { ok: false as const, error: "The lead belongs to a different customer." };
      customerId = lead.customerId;
      departmentId = lead.departmentId;
    } else if (customerId) {
      const [visible] = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), await customerVisibility(session))).limit(1);
      if (!visible) return { ok: false as const, error: "The customer was not found." };
    }
    let invoiceId: string | null = null;
    if (input.invoiceId) {
      if (!hasGrant(session, "finance.invoices", "read")) return { ok: false as const, error: "Forbidden" };
      const matches = await currentDb().select({ id: salesInvoices.id }).from(salesInvoices).where(eq(salesInvoices.id, input.invoiceId)).limit(2);
      if (matches.length !== 1) return { ok: false as const, error: "The invoice reference is missing or ambiguous." };
      invoiceId = matches[0].id;
    }
    const existing = await currentDb().select().from(documentReferences).where(and(
      eq(documentReferences.sourceLabel, input.sourceLabel.trim()),
      eq(documentReferences.documentType, input.documentType.trim()),
      eq(documentReferences.externalId, input.externalId.trim()),
    )).limit(2);
    if (existing.length > 1) return { ok: false as const, error: "That external document is ambiguous." };
    if (existing.length === 1) return { ok: true as const, id: existing[0].id };
    const [created] = await currentDb().insert(documentReferences).values({
      customerId,
      leadId: input.leadId || null,
      invoiceId,
      sourceLabel: input.sourceLabel.trim(),
      documentType: input.documentType.trim(),
      externalId: input.externalId.trim(),
      departmentId,
      referenceDate: input.referenceDate || null,
      importedValue: hasGrant(session, "finance.invoices", "read") && input.importedValue?.trim() ? input.importedValue.trim() : null,
      provenance: input.provenance?.trim() || "Entered in the CRM",
      createdBy: session.userId,
    }).returning();
    return { ok: true as const, id: created.id };
  });
}

export async function documentsForCustomer(session: Session, customerId: string) {
  if (!session.organizationId) return [];
  if (!hasGrant(session, "crm.customers", "read") && !hasGrant(session, "crm.leads", "read")) return [];
  return withTenant(session, async () => {
    const [visible] = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), await customerVisibility(session))).limit(1);
    if (!visible) return [];
    const rows = await currentDb().select().from(documentReferences).where(eq(documentReferences.customerId, customerId));
    const showValue = hasGrant(session, "finance.invoices", "read");
    return rows.map((row) => ({ ...row, importedValue: showValue ? row.importedValue : null, invoiceId: showValue ? row.invoiceId : null }));
  });
}

export async function documentsForLead(session: Session, leadId: string) {
  if (!hasGrant(session, "crm.leads", "read")) return [];
  return withTenant(session, async () => {
    const [visible] = await currentDb().select({ id: leads.id }).from(leads).where(and(eq(leads.id, leadId), await leadVisible(session))).limit(1);
    if (!visible) return [];
    const rows = await currentDb().select().from(documentReferences).where(eq(documentReferences.leadId, leadId));
    const showValue = hasGrant(session, "finance.invoices", "read");
    return rows.map((row) => ({ ...row, importedValue: showValue ? row.importedValue : null, invoiceId: showValue ? row.invoiceId : null }));
  });
}
