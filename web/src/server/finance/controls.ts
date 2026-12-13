import { and, desc, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import {
  auditEvents,
  chocolateSalesLines,
  currentCalculations,
  expectedInvoices,
  financeApprovals,
  financeExceptionEvents,
  financeExceptions,
  reconciliationCases,
  salesInvoices,
} from "../db/schema";
import { CONFLICT, noteChange, reserveIdempotency } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";
import { approvalEligibility, excludedDispositionSql, syncDuplicateGroups, type Eligibility } from "./duplicates";

const MATERIAL = new Set(["amount", "material_packaging_cost", "actual_delivery_expense", "other_direct_expenses"]);

export function eventVisible(grants: string[], entityType: string) {
  const grant = (resource: string, action = "read") => grants.includes(`${resource}:${action}`);
  if (entityType === "customer" || entityType === "contact") return grant("crm.customers");
  if (entityType === "lead") return grant("crm.leads");
  if (entityType === "task" || entityType === "follow_up") return grant("crm.tasks") || grant("crm.followups");
  if (entityType === "ticket") return grant("crm.tickets");
  if (entityType === "conversation" || entityType === "message") return grant("crm.conversations");
  if (entityType === "user") return grant("organization.users");
  if (entityType === "invoice" || entityType === "chocolate_line" || entityType === "expected_invoice") return grant("finance.invoices");
  if (entityType === "finance_exception") return grant("finance.exceptions");
  if (entityType === "reconciliation") return grant("finance.reconciliation");
  if (entityType === "finance_approval") return grant("finance.approval", "write") || grant("finance.review", "write");
  if (entityType === "external_order" || entityType === "operational_handover") return grant("sales.orders") || grant("sales.operations");
  if (entityType === "operational_evidence" || entityType === "sales_target") return grant("sales.evidence") || grant("sales.targets");
  return false;
}

export async function syncFinanceExceptions(invoiceIds?: string[]) {
  const database = currentDb();
  await syncDuplicateGroups(invoiceIds);
  const scope = invoiceIds?.length ? sql`and i.id in (${sql.join(invoiceIds.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``;
  // Copies voided or superseded in duplicate resolution leave the exception queue with an explicit note.
  await database.execute(sql`
    update finance_exceptions e set
      status = 'resolved',
      resolved_at = coalesce(e.resolved_at, now()),
      resolution_notes = case when e.resolution_notes = '' then 'This copy was voided or superseded in duplicate resolution.' else e.resolution_notes end,
      record_version = e.record_version + 1
    from sales_invoices i
    where e.organization_id = app_current_org()
      and e.status in ('open', 'reopened')
      and i.id = e.invoice_id
      and i.disposition in ('void', 'superseded')
      ${invoiceIds?.length ? sql`and e.invoice_id in (${sql.join(invoiceIds.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``}
  `);
  await database.execute(sql`
    with rules as (
      select i.id as invoice_id, i.organization_id, rule.category, rule.source_rule
      from sales_invoices i
      left join current_calculations dup on dup.invoice_id = i.id and dup.field_key = 'duplicate_count'
      left join current_calculations gp on gp.invoice_id = i.id and gp.field_key = 'calculated_gp'
      left join reconciliation_cases rc on rc.sales_invoice_id = i.id and rc.organization_id = i.organization_id
      left join invoice_duplicate_groups g on g.organization_id = i.organization_id and g.department = i.department and g.invoice_number = i.invoice_number
      join lateral (
        values
          ('duplicate_invoice', 'EQ-FIN-DUP-001', dup.result_numeric > 1 and coalesce(g.status, 'unresolved') <> 'resolved'),
          ('missing_lead_id', 'EQ-FIN-STATUS-001', i.lead_id is null or btrim(i.lead_id) = ''),
          ('incomplete_costs', 'EQ-FIN-GP-001', i.amount is null or i.material_packaging_cost is null or i.actual_delivery_expense is null or i.other_direct_expenses is null),
          ('negative_gross_profit', 'EQ-FIN-GP-001', gp.result_numeric < 0)
      ) as rule(category, source_rule, active) on rule.active
      where i.organization_id = app_current_org()
        and i.disposition not in ('void', 'superseded')
      ${scope}
    )
    insert into finance_exceptions (organization_id, invoice_id, category, severity, source_rule, status, detected_at)
    select organization_id, invoice_id, category, 'review', source_rule, 'open', now()
    from rules
    on conflict (organization_id, invoice_id, category) do update set
      status = case
        when finance_exceptions.status = 'resolved' then 'reopened'
        else finance_exceptions.status
      end,
      resolved_at = case when finance_exceptions.status = 'resolved' then null else finance_exceptions.resolved_at end,
      record_version = finance_exceptions.record_version + case when finance_exceptions.status = 'resolved' then 1 else 0 end
  `);
  await database.execute(sql`
    update finance_exceptions e set
      status = 'resolved',
      resolved_at = coalesce(e.resolved_at, now()),
      resolution_notes = case when e.resolution_notes = '' then 'The source rule no longer matches.' else e.resolution_notes end,
      record_version = e.record_version + 1
    where e.organization_id = app_current_org()
      and e.status in ('open', 'reopened')
      and e.invoice_id is not null
      ${invoiceIds?.length ? sql`and e.invoice_id in (${sql.join(invoiceIds.map((id) => sql`${id}::uuid`), sql`, `)})` : sql``}
      and not exists (
        select 1 from sales_invoices i
        left join current_calculations dup on dup.invoice_id = i.id and dup.field_key = 'duplicate_count'
        left join current_calculations gp on gp.invoice_id = i.id and gp.field_key = 'calculated_gp'
        left join reconciliation_cases rc on rc.sales_invoice_id = i.id and rc.organization_id = i.organization_id
        left join invoice_duplicate_groups g on g.organization_id = i.organization_id and g.department = i.department and g.invoice_number = i.invoice_number
        where i.id = e.invoice_id and i.disposition not in ('void', 'superseded') and (
          (e.category = 'duplicate_invoice' and dup.result_numeric > 1 and coalesce(g.status, 'unresolved') <> 'resolved')
          or (e.category = 'missing_lead_id' and (i.lead_id is null or btrim(i.lead_id) = ''))
          or (e.category = 'incomplete_costs' and (i.amount is null or i.material_packaging_cost is null or i.actual_delivery_expense is null or i.other_direct_expenses is null))
          or (e.category = 'negative_gross_profit' and gp.result_numeric < 0)
        )
      )
  `);
}

export async function linkInvoiceIdentities(invoiceIds: string[]) {
  if (!invoiceIds.length) return;
  const database = currentDb();
  await database.execute(sql`
    update sales_invoices i set
      crm_lead_id = match.lead_id,
      customer_id = coalesce(i.customer_id, match.customer_id)
    from (
      select i2.id as invoice_id, l.id as lead_id, l.customer_id
      from sales_invoices i2
      join leads l on l.organization_id = i2.organization_id
        and l.archived_at is null
        and (l.business_number = i2.lead_id or l.imported_lead_id = i2.lead_id)
      where i2.id in (${sql.join(invoiceIds.map((id) => sql`${id}::uuid`), sql`, `)})
        and i2.lead_id is not null
        and btrim(i2.lead_id) <> ''
        and (
          select count(*) from leads l2
          where l2.organization_id = i2.organization_id
            and l2.archived_at is null
            and (l2.business_number = i2.lead_id or l2.imported_lead_id = i2.lead_id)
        ) = 1
    ) match
    where i.id = match.invoice_id and i.crm_lead_id is distinct from match.lead_id
  `);
}

export async function supersedeApprovalIfMaterial(invoiceId: string, changed: string[]) {
  if (!changed.some((field) => MATERIAL.has(field))) return;
  const database = currentDb();
  const [invoice] = await database.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId)).limit(1);
  if (!invoice || (invoice.reviewState !== "approved" && invoice.reviewState !== "review_completed")) return;
  const [previous] = await database.select().from(financeApprovals).where(and(eq(financeApprovals.subjectId, invoiceId), eq(financeApprovals.subjectType, "invoice"))).orderBy(desc(financeApprovals.createdAt)).limit(1);
  await database.insert(financeApprovals).values({
    subjectType: "invoice",
    subjectId: invoiceId,
    action: "superseded",
    state: "superseded",
    notes: "A material financial input changed after the earlier review.",
    reviewerId: null,
    recordVersion: invoice.recordVersion,
    formulaVersions: previous?.formulaVersions ?? {},
    inputSnapshot: previous?.inputSnapshot ?? {},
    resultSnapshot: previous?.resultSnapshot ?? {},
    reportingPeriod: previous?.reportingPeriod,
    supersedesId: previous?.id,
  });
  await database.update(salesInvoices).set({ reviewState: "awaiting_finance_review", updatedAt: new Date() }).where(eq(salesInvoices.id, invoiceId));
  await database.insert(auditEvents).values({
    action: "finance-approval-superseded",
    entity: "sales_invoice",
    entityId: invoiceId,
    before: { review_state: invoice.reviewState },
    after: { review_state: "awaiting_finance_review", changed },
  });
}

async function snapshotFor(invoiceId: string) {
  const database = currentDb();
  const [invoice] = await database.select().from(salesInvoices).where(eq(salesInvoices.id, invoiceId)).limit(1);
  const calculations = await database.select().from(currentCalculations).where(eq(currentCalculations.invoiceId, invoiceId));
  return { invoice, calculations };
}

/**
 * Approval gate. The published EQ-FIN-DUP-001 count is the source-level duplicate signal; the separate approval-eligibility
 * calculation (`approvalEligibility`) decides whether this copy may be approved: void/superseded copies never, copies in an
 * unresolved duplicate group never, the single valid copy of a resolved group yes.
 */
export function financiallyComplete(
  invoice: typeof salesInvoices.$inferSelect,
  calculations: { fieldKey: string; resultNumeric: string | null; resultText: string | null; formulaVersionId: string }[],
  eligibility: Eligibility,
) {
  const gp = calculations.find((row) => row.fieldKey === "calculated_gp");
  const missing = [invoice.amount, invoice.materialPackagingCost, invoice.actualDeliveryExpense, invoice.otherDirectExpenses].some((value) => value === null);
  if (!eligibility.eligible) return { ok: false as const, error: eligibility.reason };
  if (!invoice.invoiceNumber || !invoice.leadId?.trim()) return { ok: false as const, error: "Invoice number and lead id are required before finance approval." };
  if (missing || !gp || gp.resultNumeric === null) return { ok: false as const, error: "Gross profit is incomplete. Missing costs stay blank and this invoice cannot be approved." };
  return { ok: true as const, negative: Number(gp.resultNumeric) < 0, versions: Object.fromEntries(calculations.map((row) => [row.fieldKey, row.formulaVersionId])) };
}

export async function reviewInvoice(
  session: Session,
  input: { invoiceId: string; action: "review_completed" | "approved" | "rejected" | "reopened"; expectedVersion: number; notes?: string; reason?: string; idempotencyKey?: string },
) {
  const allowed = input.action === "approved" || input.action === "rejected"
    ? hasGrant(session, "finance.approval", "write")
    : hasGrant(session, "finance.review", "write");
  if (!allowed) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const hash = `${input.invoiceId}|${input.action}|${input.expectedVersion}|${input.notes ?? ""}|${input.reason ?? ""}`;
    const reserved = await reserveIdempotency(session, "finance.review", input.idempotencyKey, hash);
    if (!reserved.fresh) {
      if (reserved.conflict) return { ok: false as const, error: "This review was already submitted with different details." };
      return { ok: true as const, id: reserved.recordId ?? input.invoiceId, replayed: true };
    }
    const { invoice, calculations } = await snapshotFor(input.invoiceId);
    if (!invoice) return { ok: false as const, error: "Invoice was not found." };
    if (invoice.recordVersion !== input.expectedVersion) return { ok: false as const, conflict: true, error: CONFLICT };
    const eligibility = await approvalEligibility(invoice);
    if (input.action !== "rejected" && (eligibility.disposition === "void" || eligibility.disposition === "superseded")) {
      return { ok: false as const, error: eligibility.reason };
    }
    if (input.action === "approved") {
      const ready = financiallyComplete(invoice, calculations, eligibility);
      if (!ready.ok) return ready;
      if (ready.negative && !input.notes?.trim()) return { ok: false as const, error: "A negative gross profit needs a finance note before explicit approval." };
    }
    if ((input.action === "rejected" || input.action === "reopened") && !input.reason?.trim()) {
      return { ok: false as const, error: "Enter the reason." };
    }
    const state = input.action === "approved" ? "approved" : input.action === "rejected" ? "rejected" : input.action === "reopened" ? "awaiting_finance_review" : "review_completed";
    const [approval] = await currentDb().insert(financeApprovals).values({
      subjectType: "invoice",
      subjectId: invoice.id,
      action: input.action,
      state,
      notes: input.notes?.trim() ?? "",
      rejectionReason: input.action === "rejected" ? input.reason!.trim() : "",
      reopenReason: input.action === "reopened" ? input.reason!.trim() : "",
      reviewerId: session.userId,
      recordVersion: invoice.recordVersion,
      formulaVersions: Object.fromEntries(calculations.map((row) => [row.fieldKey, row.formulaVersionId])),
      inputSnapshot: {
        amount: invoice.amount,
        material_packaging_cost: invoice.materialPackagingCost,
        actual_delivery_expense: invoice.actualDeliveryExpense,
        other_direct_expenses: invoice.otherDirectExpenses,
        lead_id: invoice.leadId,
        invoice_number: invoice.invoiceNumber,
        department: invoice.department,
      },
      resultSnapshot: {
        ...Object.fromEntries(calculations.map((row) => [row.fieldKey, row.resultNumeric ?? row.resultText])),
        effective_duplicate_count: eligibility.effectiveDuplicateCount,
        disposition: eligibility.disposition,
      },
      reportingPeriod: null,
      idempotencyKey: input.idempotencyKey?.trim() ?? "",
    }).returning();
    const [updated] = await currentDb().update(salesInvoices).set({
      reviewState: state,
      recordVersion: sql`${salesInvoices.recordVersion} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(salesInvoices.id, invoice.id), eq(salesInvoices.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(auditEvents).values({
      actorId: session.userId,
      action: `finance-${input.action}`,
      entity: "sales_invoice",
      entityId: invoice.id,
      before: { review_state: invoice.reviewState, record_version: invoice.recordVersion },
      after: { review_state: state, approval_id: approval.id, record_version: updated.recordVersion },
    });
    await noteChange("finance_approval", approval.id, input.action, updated.recordVersion);
    const { finishIdempotency } = await import("../ops/changes");
    await finishIdempotency(session, "finance.review", input.idempotencyKey, approval.id);
    return { ok: true as const, id: approval.id, replayed: false };
  });
}

export async function listExceptions(session: Session, query: { status?: string; category?: string }) {
  if (!hasGrant(session, "finance.exceptions", "read")) return null;
  return withTenant(session, async () => {
    const filters = [];
    if (query.status) filters.push(eq(financeExceptions.status, query.status));
    if (query.category) filters.push(eq(financeExceptions.category, query.category));
    const rows = await currentDb().select().from(financeExceptions).where(filters.length ? and(...filters) : undefined).orderBy(desc(financeExceptions.detectedAt)).limit(200);
    return rows;
  });
}

export async function resolveException(session: Session, input: { id: string; expectedVersion: number; notes: string; reopen?: boolean }) {
  if (!hasGrant(session, "finance.exceptions", "resolve")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [existing] = await currentDb().select().from(financeExceptions).where(eq(financeExceptions.id, input.id)).limit(1);
    if (!existing) return { ok: false as const, error: "Exception was not found." };
    if (existing.recordVersion !== input.expectedVersion) return { ok: false as const, conflict: true, error: CONFLICT };
    const status = input.reopen ? "reopened" : "resolved";
    const [updated] = await currentDb().update(financeExceptions).set({
      status,
      resolutionNotes: input.notes.trim(),
      resolvedAt: input.reopen ? null : new Date(),
      recordVersion: sql`${financeExceptions.recordVersion} + 1`,
    }).where(and(eq(financeExceptions.id, input.id), eq(financeExceptions.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(financeExceptionEvents).values({
      exceptionId: updated.id,
      actorId: session.userId,
      action: status,
      note: input.notes.trim(),
    });
    await noteChange("finance_exception", updated.id, status, updated.recordVersion);
    return { ok: true as const };
  });
}

export async function assignException(session: Session, id: string, expectedVersion: number, assignee: string) {
  if (!hasGrant(session, "finance.exceptions", "assign")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [updated] = await currentDb().update(financeExceptions).set({
      assignedTo: assignee || null,
      recordVersion: sql`${financeExceptions.recordVersion} + 1`,
    }).where(and(eq(financeExceptions.id, id), eq(financeExceptions.recordVersion, expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(financeExceptionEvents).values({ exceptionId: id, actorId: session.userId, action: "assigned", note: assignee });
    return { ok: true as const };
  });
}

export async function rebuildReconciliation(session: Session) {
  if (!hasGrant(session, "finance.reconciliation", "write") && !hasGrant(session, "finance.reconciliation", "read")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const expected = await currentDb().select().from(expectedInvoices);
    for (const row of expected) {
      const matches = await currentDb().select().from(salesInvoices).where(and(eq(salesInvoices.department, row.department), eq(salesInvoices.invoiceNumber, row.expectedReference)));
      let state = "missing";
      let salesInvoiceId: string | null = null;
      let importedAmount: string | null = null;
      if (matches.length > 1) state = "ambiguous";
      else if (matches.length === 1) {
        salesInvoiceId = matches[0].id;
        importedAmount = matches[0].amount;
        const amountsDiffer = row.expectedAmount !== null && matches[0].amount !== null && row.expectedAmount !== matches[0].amount;
        state = amountsDiffer ? "amount_mismatch" : "matched";
      }
      const [existing] = await currentDb().select().from(reconciliationCases).where(eq(reconciliationCases.expectedInvoiceId, row.id)).limit(1);
      if (existing?.state === "resolved") continue;
      if (existing) {
        await currentDb().update(reconciliationCases).set({
          state,
          matchCount: matches.length,
          salesInvoiceId,
          expectedAmount: row.expectedAmount,
          importedAmount,
          updatedAt: new Date(),
          recordVersion: sql`${reconciliationCases.recordVersion} + 1`,
        }).where(eq(reconciliationCases.id, existing.id));
      } else {
        await currentDb().insert(reconciliationCases).values({
          expectedInvoiceId: row.id,
          salesInvoiceId,
          state,
          matchCount: matches.length,
          expectedAmount: row.expectedAmount,
          importedAmount,
        });
      }
    }
    const unmatched = await currentDb().select({ id: salesInvoices.id }).from(salesInvoices).where(sql`
      not exists (
        select 1 from expected_invoices e
        where e.organization_id = sales_invoices.organization_id
          and e.department = sales_invoices.department
          and e.expected_reference = sales_invoices.invoice_number
      )
    `);
    await noteChange("reconciliation", session.organizationId!, "rebuilt", expected.length);
    return { ok: true as const, expected: expected.length, unmatchedInvoices: unmatched.length };
  });
}

export async function resolveReconciliation(session: Session, input: { caseId: string; expectedVersion: number; salesInvoiceId?: string; notes: string }) {
  if (!hasGrant(session, "finance.reconciliation", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [existing] = await currentDb().select().from(reconciliationCases).where(eq(reconciliationCases.id, input.caseId)).limit(1);
    if (!existing) return { ok: false as const, error: "Reconciliation case was not found." };
    if (existing.recordVersion !== input.expectedVersion) return { ok: false as const, conflict: true, error: CONFLICT };
    if (input.salesInvoiceId) {
      const [invoice] = await currentDb().select().from(salesInvoices).where(eq(salesInvoices.id, input.salesInvoiceId)).limit(1);
      if (!invoice) return { ok: false as const, error: "The selected invoice was not found in this organization." };
    }
    const [updated] = await currentDb().update(reconciliationCases).set({
      state: "resolved",
      salesInvoiceId: input.salesInvoiceId || existing.salesInvoiceId,
      notes: input.notes.trim(),
      reviewerId: session.userId,
      resolvedAt: new Date(),
      recordVersion: sql`${reconciliationCases.recordVersion} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(reconciliationCases.id, input.caseId), eq(reconciliationCases.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(auditEvents).values({
      actorId: session.userId,
      action: "reconciliation-resolved",
      entity: "reconciliation_case",
      entityId: updated.id,
      before: { state: existing.state },
      after: { state: "resolved", sales_invoice_id: updated.salesInvoiceId, notes: updated.notes },
    });
    return { ok: true as const };
  });
}

export async function listExpected(session: Session) {
  if (!hasGrant(session, "finance.invoices", "read")) return null;
  return withTenant(session, async () => currentDb().select().from(expectedInvoices).orderBy(expectedInvoices.expectedReference).limit(200));
}

export async function listReconciliation(session: Session) {
  if (!hasGrant(session, "finance.reconciliation", "read")) return null;
  return withTenant(session, async () => currentDb().select().from(reconciliationCases).orderBy(desc(reconciliationCases.updatedAt)).limit(200));
}

export async function listApprovals(session: Session, subjectId?: string) {
  if (!hasGrant(session, "finance.review", "write") && !hasGrant(session, "finance.approval", "write") && !hasGrant(session, "finance.invoices", "read")) return null;
  return withTenant(session, async () => {
    const filters = [eq(financeApprovals.subjectType, "invoice")];
    if (subjectId) filters.push(eq(financeApprovals.subjectId, subjectId));
    return currentDb().select().from(financeApprovals).where(and(...filters)).orderBy(desc(financeApprovals.createdAt)).limit(100);
  });
}

export async function listChocolate(session: Session) {
  if (!hasGrant(session, "finance.invoices", "read")) return null;
  return withTenant(session, async () => currentDb().select().from(chocolateSalesLines).orderBy(chocolateSalesLines.invoiceNumber).limit(200));
}

export async function financeOverview(session: Session) {
  if (!hasGrant(session, "finance.invoices", "read")) return null;
  return withTenant(session, async () => {
    const database = currentDb();
    const [invoices] = await database.select({ n: sql<number>`count(*)::int` }).from(salesInvoices);
    const [chocolateLines] = await database.select({ n: sql<number>`count(*)::int` }).from(chocolateSalesLines);
    const [expected] = await database.select({ n: sql<number>`count(*)::int` }).from(expectedInvoices);
    const [openExceptions] = await database.select({ n: sql<number>`count(*)::int` }).from(financeExceptions).where(sql`${financeExceptions.status} in ('open', 'reopened')`);
    const [openReconciliation] = await database.select({ n: sql<number>`count(*)::int` }).from(reconciliationCases).where(sql`${reconciliationCases.state} <> 'resolved'`);
    const [approved] = await database.select({ n: sql<number>`count(*)::int` }).from(salesInvoices).where(eq(salesInvoices.reviewState, "approved"));
    return {
      invoices: invoices?.n ?? 0,
      chocolateLines: chocolateLines?.n ?? 0,
      expectedInvoices: expected?.n ?? 0,
      openExceptions: openExceptions?.n ?? 0,
      openReconciliation: openReconciliation?.n ?? 0,
      approved: approved?.n ?? 0,
    };
  });
}

export async function exceptionHistory(session: Session, id: string) {
  if (!hasGrant(session, "finance.exceptions", "read")) return [];
  return withTenant(session, async () => currentDb().select().from(financeExceptionEvents).where(eq(financeExceptionEvents.exceptionId, id)).orderBy(financeExceptionEvents.createdAt));
}
