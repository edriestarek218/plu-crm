import { and, desc, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { auditEvents, partnerCases, salesInvoices } from "../db/schema";
import { CONFLICT } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";

export const PARTNER_STEPS = ["coordination", "finance", "warehouse", "reconciliation"] as const;
export type PartnerStep = (typeof PARTNER_STEPS)[number];

export const STEP_LABELS: Record<PartnerStep, string> = {
  coordination: "Order coordination complete",
  finance: "Finance handover",
  warehouse: "Warehouse handover",
  reconciliation: "Partner reconciliation",
};

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

type CaseRow = typeof partnerCases.$inferSelect;

export function canConfirm(session: Session, step: PartnerStep) {
  if (step === "reconciliation") return hasGrant(session, "partners.coordination", "confirm") || hasGrant(session, "partners.finance", "confirm");
  return hasGrant(session, `partners.${step}`, "confirm");
}

function confirmedAt(row: CaseRow, step: PartnerStep) {
  return { coordination: row.coordinationAt, finance: row.financeAt, warehouse: row.warehouseAt, reconciliation: row.reconciliationAt }[step];
}

export function closureDue(month: string) {
  const [year, mon] = month.split("-").map(Number);
  return new Date(Date.UTC(year, mon, 0)).toISOString().slice(0, 10);
}

/** Closed only when all four confirmations exist and any exception has been resolved. */
export function caseState(row: Pick<CaseRow, "coordinationAt" | "financeAt" | "warehouseAt" | "reconciliationAt" | "exception" | "exceptionResolvedAt" | "month">, today = new Date().toISOString().slice(0, 10)) {
  const confirmations = [row.coordinationAt, row.financeAt, row.warehouseAt, row.reconciliationAt].filter(Boolean).length;
  const openException = Boolean(row.exception) && !row.exceptionResolvedAt;
  const closed = confirmations === 4 && !openException;
  const due = closureDue(row.month);
  return { confirmations, openException, closed, due, overdue: !closed && today > due };
}

export async function listPartnerCases(session: Session) {
  if (!session.organizationId || !hasGrant(session, "partners.cases", "read")) return null;
  return withTenant(session, async () => {
    const rows = await currentDb().select().from(partnerCases).orderBy(desc(partnerCases.month), desc(partnerCases.createdAt)).limit(500);
    return rows.map((row) => ({ ...row, ...caseState(row) }));
  });
}

async function nextCaseNumber() {
  const [row] = await currentDb().select({ n: sql<number>`coalesce(max(nullif(regexp_replace(${partnerCases.caseNumber}, '\\D', '', 'g'), '')::int), 0)::int` }).from(partnerCases);
  return `PC-${String((row?.n ?? 0) + 1).padStart(4, "0")}`;
}

export async function createPartnerCase(session: Session, input: { month: string; partner: string; invoiceRef: string; leadRef?: string; partnerItem?: string; evidence?: string; notes?: string }) {
  if (!session.organizationId || !hasGrant(session, "partners.cases", "write")) return { ok: false as const, error: "Forbidden" };
  if (!MONTH.test(input.month)) return { ok: false as const, error: "Choose the month." };
  if (!input.partner.trim()) return { ok: false as const, error: "Enter the partner." };
  if (!input.invoiceRef.trim()) return { ok: false as const, error: "Enter the invoice or order number." };
  return withTenant(session, async () => {
    let leadRef = input.leadRef?.trim() ?? "";
    if (!leadRef) {
      const [invoice] = await currentDb().select({ leadId: salesInvoices.leadId }).from(salesInvoices).where(eq(salesInvoices.invoiceNumber, input.invoiceRef.trim())).limit(1);
      leadRef = invoice?.leadId ?? "";
    }
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const caseNumber = await nextCaseNumber();
      const [created] = await currentDb().insert(partnerCases).values({
        caseNumber, month: `${input.month}-01`, partner: input.partner.trim(), invoiceRef: input.invoiceRef.trim(), leadRef,
        partnerItem: input.partnerItem?.trim() ?? "", evidence: input.evidence?.trim() ?? "", notes: input.notes?.trim() ?? "", createdBy: session.userId,
      }).onConflictDoNothing().returning();
      if (created) {
        await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "partner_case.created", entity: "partner_case", entityId: created.id, after: { caseNumber, partner: created.partner, invoiceRef: created.invoiceRef } });
        return { ok: true as const, id: created.id, number: caseNumber };
      }
    }
    return { ok: false as const, error: "Could not allocate a case number. Try again." };
  });
}

export async function confirmPartnerStep(session: Session, input: { id: string; expectedVersion: number; step: string }) {
  if (!session.organizationId || !(PARTNER_STEPS as readonly string[]).includes(input.step)) return { ok: false as const, error: "Unknown confirmation." };
  const step = input.step as PartnerStep;
  if (!canConfirm(session, step)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [row] = await currentDb().select().from(partnerCases).where(eq(partnerCases.id, input.id)).limit(1);
    if (!row) return { ok: false as const, error: "Partner case not found." };
    if (confirmedAt(row, step)) return { ok: false as const, error: `${STEP_LABELS[step]} is already confirmed.` };
    if (step === "reconciliation") {
      if (!row.coordinationAt || !row.financeAt || !row.warehouseAt) return { ok: false as const, error: "Reconciliation comes after coordination, finance and warehouse are confirmed." };
      if (row.financeBy === session.userId) return { ok: false as const, error: "The person who confirmed the finance handover cannot also confirm reconciliation." };
    }
    const now = new Date();
    const set = {
      coordination: { coordinationBy: session.userId, coordinationAt: now },
      finance: { financeBy: session.userId, financeAt: now },
      warehouse: { warehouseBy: session.userId, warehouseAt: now },
      reconciliation: { reconciliationBy: session.userId, reconciliationAt: now },
    }[step];
    const [updated] = await currentDb().update(partnerCases).set({ ...set, recordVersion: sql`${partnerCases.recordVersion} + 1`, updatedAt: now })
      .where(and(eq(partnerCases.id, row.id), eq(partnerCases.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: `partner_case.${step}_confirmed`, entity: "partner_case", entityId: row.id, after: { step } });
    return { ok: true as const, closed: caseState(updated).closed };
  });
}

/** Anyone who can work the case can raise an exception; resolving one needs case write rights and a note. */
export async function setPartnerException(session: Session, input: { id: string; expectedVersion: number; exception?: string; resolve?: boolean; note?: string }) {
  if (!session.organizationId || !hasGrant(session, "partners.cases", "read")) return { ok: false as const, error: "Forbidden" };
  const raising = !input.resolve;
  if (raising && !(hasGrant(session, "partners.cases", "write") || PARTNER_STEPS.some((step) => canConfirm(session, step)))) return { ok: false as const, error: "Forbidden" };
  if (!raising && !hasGrant(session, "partners.cases", "write")) return { ok: false as const, error: "Forbidden" };
  if (raising && !input.exception?.trim()) return { ok: false as const, error: "Describe the exception." };
  if (!raising && !input.note?.trim()) return { ok: false as const, error: "Explain how the exception was resolved." };
  return withTenant(session, async () => {
    const [row] = await currentDb().select().from(partnerCases).where(eq(partnerCases.id, input.id)).limit(1);
    if (!row) return { ok: false as const, error: "Partner case not found." };
    if (!raising && !row.exception) return { ok: false as const, error: "There is no exception to resolve." };
    const now = new Date();
    const set = raising
      ? { exception: input.exception!.trim(), exceptionResolvedAt: null }
      : { exceptionResolvedAt: now, notes: `${row.notes}${row.notes ? "\n" : ""}Resolved: ${input.note!.trim()}` };
    const [updated] = await currentDb().update(partnerCases).set({ ...set, recordVersion: sql`${partnerCases.recordVersion} + 1`, updatedAt: now })
      .where(and(eq(partnerCases.id, row.id), eq(partnerCases.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: raising ? "partner_case.exception_raised" : "partner_case.exception_resolved", entity: "partner_case", entityId: row.id, before: { exception: row.exception }, after: { exception: updated.exception, resolved: Boolean(updated.exceptionResolvedAt) } });
    return { ok: true as const };
  });
}
