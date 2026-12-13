/**
 * Duplicate Resolution — Finance → Review queue.
 *
 * Every imported source row stays in `sales_invoices` with its provenance (sheet, row, batch, fingerprint).
 * A duplicate *group* is one (department, invoice number) that has more than one imported copy. Finance marks
 * exactly one copy `valid` and every other copy `superseded` (an older revision of the same invoice) or `void`
 * (an invalid copy). Until a group is resolved, none of its copies can receive financial approval.
 *
 * The published equation EQ-FIN-DUP-001 (`count_where(department, invoice_number)`) is left untouched: it is the
 * source-level duplicate count used for workbook reconciliation. The *effective* duplicate count and the approval
 * eligibility below are a separate calculation that ignores void and superseded copies.
 */
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import {
  auditEvents,
  currentCalculations,
  financeApprovals,
  invoiceDuplicateEvents,
  invoiceDuplicateGroups,
  salesInvoices,
} from "../db/schema";
import { CONFLICT, noteChange } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";

export const DISPOSITIONS = ["active", "valid", "superseded", "void"] as const;
export type Disposition = (typeof DISPOSITIONS)[number];
/** Copies with these dispositions never enter eligible or verified totals, KPIs, commissions or payroll. */
export const EXCLUDED_DISPOSITIONS: readonly Disposition[] = ["void", "superseded"];
export const excludedDispositionSql = sql`${salesInvoices.disposition} not in ('void', 'superseded')`;

export type Invoice = typeof salesInvoices.$inferSelect;
export type DuplicateGroup = typeof invoiceDuplicateGroups.$inferSelect;

/** Fields compared side by side. Confidential cost and GP fields are filtered for readers without the grant. */
export const COMPARED_FIELDS = [
  { key: "leadId", label: "Lead ID", kind: "text" },
  { key: "orderDate", label: "Order date", kind: "text" },
  { key: "osossCustomerId", label: "Ossos customer ID", kind: "text" },
  { key: "subtotal", label: "Subtotal", kind: "money" },
  { key: "totalDiscount", label: "Discount", kind: "money" },
  { key: "deliveryCustomerCharge", label: "Customer delivery charge", kind: "money" },
  { key: "amount", label: "Invoice amount (revenue)", kind: "money" },
  { key: "materialPackagingCost", label: "Materials & packaging", kind: "money", confidential: "finance.costs" },
  { key: "actualDeliveryExpense", label: "Actual delivery expense", kind: "money", confidential: "finance.costs" },
  { key: "otherDirectExpenses", label: "Other direct expenses", kind: "money", confidential: "finance.costs" },
  { key: "osossProvisionalNetProfit", label: "Ossos provisional net profit", kind: "money", confidential: "finance.costs" },
  { key: "directCosts", label: "Direct costs (sum)", kind: "money", confidential: "finance.costs" },
  { key: "calculatedGp", label: "Calculated GP (EQ-FIN-GP-001)", kind: "money", confidential: "finance.gross_profit" },
  { key: "sourceSheet", label: "Source sheet", kind: "text" },
  { key: "sourceRow", label: "Source row", kind: "text" },
  { key: "sourceSystem", label: "Source system", kind: "text" },
  { key: "importBatchId", label: "Import batch", kind: "text" },
  { key: "sourceFingerprint", label: "Source fingerprint", kind: "text" },
  { key: "reviewState", label: "Review state", kind: "text" },
  { key: "disposition", label: "Disposition", kind: "text" },
] as const;
export type ComparedField = (typeof COMPARED_FIELDS)[number];

function money(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(4) : String(value);
}

export type GroupMember = {
  invoice: Invoice;
  duplicateCount: number | null;
  calculatedGp: string | null;
  directCosts: string | null;
  values: Record<string, string | null>;
};

export type GroupView = {
  group: DuplicateGroup;
  members: GroupMember[];
  differingFields: string[];
  eligibility: Record<string, Eligibility>;
  events: (typeof invoiceDuplicateEvents.$inferSelect)[];
};

export type Eligibility = {
  eligible: boolean;
  reason: string;
  disposition: Disposition;
  sourceDuplicateCount: number | null;
  effectiveDuplicateCount: number;
  groupStatus: string | null;
};

/**
 * Recomputes groups for every (department, invoice number) with more than one copy. Idempotent. A resolved group
 * whose effective count is no longer exactly one (a new copy arrived) is reopened and its copies are blocked again.
 */
export async function syncDuplicateGroups(invoiceIds?: string[]) {
  const database = currentDb();
  const scope = invoiceIds?.length
    ? sql`and (department, invoice_number) in (select department, invoice_number from sales_invoices where id in (${sql.join(invoiceIds.map((id) => sql`${id}::uuid`), sql`, `)}))`
    : sql``;
  await database.execute(sql`
    insert into invoice_duplicate_groups (organization_id, department, invoice_number, status, member_count, effective_count, detected_at, updated_at)
    select organization_id, department, invoice_number, 'unresolved', count(*)::int,
           (count(*) filter (where disposition not in ('void', 'superseded')))::int, now(), now()
    from sales_invoices
    where organization_id = app_current_org() ${scope}
    group by organization_id, department, invoice_number
    having count(*) > 1
    on conflict (organization_id, department, invoice_number) do update set
      member_count = excluded.member_count,
      effective_count = excluded.effective_count,
      updated_at = now()
  `);
  const reopened = await database.execute<{ id: string; department: string; invoice_number: string; effective_count: number }>(sql`
    update invoice_duplicate_groups g set
      status = 'reopened',
      record_version = g.record_version + 1,
      note = case when g.note = '' then 'Reopened automatically: the number of effective copies changed.' else g.note end,
      updated_at = now()
    where g.organization_id = app_current_org()
      and g.status = 'resolved'
      and g.effective_count <> 1
    returning g.id, g.department, g.invoice_number, g.effective_count
  `);
  for (const row of reopened) {
    await database.insert(invoiceDuplicateEvents).values({
      groupId: row.id,
      action: "reopened",
      reason: `Automatic: ${row.effective_count} effective copies after a new import.`,
      after: { status: "reopened", effective_count: row.effective_count },
    });
    // An approval granted while the group was resolved no longer stands once another copy appears.
    const members = await database.select().from(salesInvoices)
      .where(and(eq(salesInvoices.department, row.department), eq(salesInvoices.invoiceNumber, row.invoice_number)));
    for (const invoice of members) {
      await supersedeApprovals(invoice, null, "A new copy of this invoice number was imported; the duplicate group was reopened and the earlier approval no longer stands.");
    }
  }
}

async function loadGroupRows(groupIds?: string[], status?: string) {
  const database = currentDb();
  const filters = [];
  if (groupIds?.length) filters.push(inArray(invoiceDuplicateGroups.id, groupIds));
  if (status === "open") filters.push(sql`${invoiceDuplicateGroups.status} in ('unresolved', 'reopened')`);
  else if (status) filters.push(eq(invoiceDuplicateGroups.status, status));
  return database.select().from(invoiceDuplicateGroups).where(filters.length ? and(...filters) : undefined).orderBy(desc(invoiceDuplicateGroups.detectedAt)).limit(200);
}

async function membersFor(group: DuplicateGroup): Promise<GroupMember[]> {
  const database = currentDb();
  const rows = await database.select().from(salesInvoices)
    .where(and(eq(salesInvoices.department, group.department), eq(salesInvoices.invoiceNumber, group.invoiceNumber)))
    .orderBy(salesInvoices.sourceRow, salesInvoices.createdAt);
  const calcs = rows.length
    ? await database.select().from(currentCalculations).where(inArray(currentCalculations.invoiceId, rows.map((row) => row.id)))
    : [];
  return rows.map((invoice) => {
    const dup = calcs.find((row) => row.invoiceId === invoice.id && row.fieldKey === "duplicate_count")?.resultNumeric ?? null;
    const gp = calcs.find((row) => row.invoiceId === invoice.id && row.fieldKey === "calculated_gp")?.resultNumeric ?? null;
    const costs = [invoice.materialPackagingCost, invoice.actualDeliveryExpense, invoice.otherDirectExpenses];
    const directCosts = costs.some((value) => value === null) ? null : costs.reduce((sum, value) => sum + Number(value), 0).toFixed(4);
    const values: Record<string, string | null> = {};
    for (const field of COMPARED_FIELDS) {
      if (field.key === "calculatedGp") values[field.key] = money(gp);
      else if (field.key === "directCosts") values[field.key] = directCosts;
      else {
        const raw = invoice[field.key as keyof Invoice];
        values[field.key] = field.kind === "money" ? money(raw as string | null) : raw === null || raw === undefined ? null : String(raw);
      }
    }
    return { invoice, duplicateCount: dup === null ? null : Number(dup), calculatedGp: gp, directCosts, values };
  });
}

export function differingFields(members: GroupMember[]) {
  return COMPARED_FIELDS.filter((field) => {
    if (field.key === "disposition" || field.key === "reviewState") return false;
    const first = members[0]?.values[field.key] ?? null;
    return members.some((member) => (member.values[field.key] ?? null) !== first);
  }).map((field) => field.key);
}

export function eligibilityFor(invoice: Invoice, group: DuplicateGroup | null, sourceDuplicateCount: number | null, effectiveCount: number): Eligibility {
  const disposition = invoice.disposition as Disposition;
  const base = { disposition, sourceDuplicateCount, effectiveDuplicateCount: effectiveCount, groupStatus: group?.status ?? null };
  if (disposition === "void") return { ...base, eligible: false, reason: "This copy was voided in duplicate resolution and is excluded from financial totals." };
  if (disposition === "superseded") return { ...base, eligible: false, reason: "This copy was superseded by another record and is excluded from financial totals." };
  if (group && group.status !== "resolved") {
    return { ...base, eligible: false, reason: `Duplicate invoice reference: ${group.memberCount} imported copies, ${effectiveCount} effective. Finance must resolve the duplicate group before approval.` };
  }
  if (!group && sourceDuplicateCount !== null && sourceDuplicateCount > 1) {
    return { ...base, eligible: false, reason: "Duplicate invoice reference detected by EQ-FIN-DUP-001; the duplicate group has not been synchronised yet." };
  }
  if (group && effectiveCount !== 1) return { ...base, eligible: false, reason: "The duplicate group is resolved but does not have exactly one effective copy." };
  return { ...base, eligible: true, reason: group ? "Resolved duplicate group; this is the valid copy." : "No duplicate reference." };
}

/** Separate approval-eligibility calculation for one invoice (void/superseded, unresolved group). */
export async function approvalEligibility(invoice: Invoice): Promise<Eligibility> {
  const database = currentDb();
  const [group] = await database.select().from(invoiceDuplicateGroups)
    .where(and(eq(invoiceDuplicateGroups.department, invoice.department), eq(invoiceDuplicateGroups.invoiceNumber, invoice.invoiceNumber))).limit(1);
  const [dup] = await database.select({ value: currentCalculations.resultNumeric }).from(currentCalculations)
    .where(and(eq(currentCalculations.invoiceId, invoice.id), eq(currentCalculations.fieldKey, "duplicate_count"))).limit(1);
  const [effective] = await database.select({ n: sql<number>`count(*)::int` }).from(salesInvoices)
    .where(and(eq(salesInvoices.department, invoice.department), eq(salesInvoices.invoiceNumber, invoice.invoiceNumber), excludedDispositionSql));
  return eligibilityFor(invoice, group ?? null, dup?.value === null || dup?.value === undefined ? null : Number(dup.value), effective?.n ?? 1);
}

export async function listDuplicateGroups(session: Session, query: { status?: string; groupId?: string } = {}): Promise<GroupView[] | null> {
  if (!hasGrant(session, "finance.exceptions", "read")) return null;
  return withTenant(session, async () => {
    // Idempotent: also picks up copies imported before duplicate groups existed.
    if (!query.groupId) await syncDuplicateGroups();
    const groups = await loadGroupRows(query.groupId ? [query.groupId] : undefined, query.status);
    const views: GroupView[] = [];
    for (const group of groups) {
      const members = await membersFor(group);
      const effective = members.filter((member) => !EXCLUDED_DISPOSITIONS.includes(member.invoice.disposition as Disposition)).length;
      const eligibility = Object.fromEntries(members.map((member) => [member.invoice.id, eligibilityFor(member.invoice, group, member.duplicateCount, effective)]));
      const events = await currentDb().select().from(invoiceDuplicateEvents).where(eq(invoiceDuplicateEvents.groupId, group.id)).orderBy(desc(invoiceDuplicateEvents.createdAt)).limit(50);
      views.push({ group, members, differingFields: differingFields(members), eligibility, events });
    }
    return views;
  });
}

/** Removes confidential compared fields for readers without the cost / GP grants. */
export function visibleComparedFields(session: Session) {
  return COMPARED_FIELDS.filter((field) => {
    const confidential = "confidential" in field ? field.confidential : null;
    return !confidential || hasGrant(session, confidential, "read");
  });
}

async function supersedeApprovals(invoice: Invoice, actorId: string | null, why: string) {
  const database = currentDb();
  if (invoice.reviewState !== "approved" && invoice.reviewState !== "review_completed") return;
  const [previous] = await database.select().from(financeApprovals)
    .where(and(eq(financeApprovals.subjectId, invoice.id), eq(financeApprovals.subjectType, "invoice"))).orderBy(desc(financeApprovals.createdAt)).limit(1);
  await database.insert(financeApprovals).values({
    subjectType: "invoice",
    subjectId: invoice.id,
    action: "superseded",
    state: "superseded",
    notes: why,
    reviewerId: actorId,
    recordVersion: invoice.recordVersion,
    formulaVersions: previous?.formulaVersions ?? {},
    inputSnapshot: previous?.inputSnapshot ?? {},
    resultSnapshot: previous?.resultSnapshot ?? {},
    reportingPeriod: previous?.reportingPeriod,
    supersedesId: previous?.id,
  });
  await database.update(salesInvoices).set({ reviewState: "awaiting_finance_review", updatedAt: new Date() }).where(eq(salesInvoices.id, invoice.id));
  await database.insert(auditEvents).values({
    actorId,
    action: "finance-approval-superseded",
    entity: "sales_invoice",
    entityId: invoice.id,
    before: { review_state: invoice.reviewState },
    after: { review_state: "awaiting_finance_review", reason: why },
  });
}

export type ResolutionDecision = { invoiceId: string; disposition: "valid" | "superseded" | "void" };

/**
 * Records a resolution for one group: exactly one valid copy, every other copy superseded or void. Reason and evidence are
 * mandatory. Any earlier approval on any copy is superseded: Finance approves the valid copy again in a separate step.
 */
export async function resolveDuplicateGroup(
  session: Session,
  input: { groupId: string; expectedVersion: number; decisions: ResolutionDecision[]; reason: string; evidence: string },
) {
  if (!hasGrant(session, "finance.duplicates", "resolve")) return { ok: false as const, error: "Forbidden" };
  const reason = input.reason.trim();
  const evidence = input.evidence.trim();
  if (reason.length < 10) return { ok: false as const, error: "Enter a resolution reason (at least 10 characters) explaining why this copy is the valid record." };
  if (!evidence) return { ok: false as const, error: "Supporting evidence is required (Ossos order reference, payment proof, customer confirmation, or a document link)." };
  return withTenant(session, async () => {
    const database = currentDb();
    const [group] = await database.select().from(invoiceDuplicateGroups).where(eq(invoiceDuplicateGroups.id, input.groupId)).limit(1);
    if (!group) return { ok: false as const, error: "Duplicate group was not found." };
    if (group.recordVersion !== input.expectedVersion) return { ok: false as const, conflict: true, error: CONFLICT };
    const members = await database.select().from(salesInvoices)
      .where(and(eq(salesInvoices.department, group.department), eq(salesInvoices.invoiceNumber, group.invoiceNumber)));
    if (members.length < 2) return { ok: false as const, error: "This group no longer has more than one copy." };
    const byId = new Map(members.map((row) => [row.id, row]));
    const decided = new Map<string, ResolutionDecision["disposition"]>();
    for (const decision of input.decisions) {
      if (!byId.has(decision.invoiceId)) return { ok: false as const, error: "A decision refers to an invoice outside this group." };
      if (!["valid", "superseded", "void"].includes(decision.disposition)) return { ok: false as const, error: "Choose valid, superseded or void for every copy." };
      decided.set(decision.invoiceId, decision.disposition);
    }
    if (decided.size !== members.length) return { ok: false as const, error: "Decide every copy in the group, or record a note and leave the group unresolved." };
    const validIds = [...decided.entries()].filter(([, disposition]) => disposition === "valid").map(([id]) => id);
    if (validIds.length !== 1) return { ok: false as const, error: "Exactly one copy must be marked valid. If both copies are genuine separate invoices, leave the group unresolved and correct the invoice number at the source." };
    const validId = validIds[0];
    const now = new Date();
    for (const invoice of members) {
      const disposition = decided.get(invoice.id)!;
      await database.update(salesInvoices).set({
        disposition,
        dispositionReason: reason,
        dispositionEvidence: evidence,
        dispositionBy: session.userId,
        dispositionAt: now,
        supersededByInvoiceId: disposition === "superseded" ? validId : null,
        recordVersion: sql`${salesInvoices.recordVersion} + 1`,
        updatedAt: now,
      }).where(eq(salesInvoices.id, invoice.id));
      await database.insert(invoiceDuplicateEvents).values({
        groupId: group.id,
        invoiceId: invoice.id,
        actorId: session.userId,
        action: `disposition:${disposition}`,
        reason,
        evidence,
        before: { disposition: invoice.disposition, review_state: invoice.reviewState, superseded_by: invoice.supersededByInvoiceId },
        after: { disposition, superseded_by: disposition === "superseded" ? validId : null },
      });
      await database.insert(auditEvents).values({
        actorId: session.userId,
        action: `duplicate-${disposition}`,
        entity: "sales_invoice",
        entityId: invoice.id,
        before: { disposition: invoice.disposition },
        after: { disposition, group_id: group.id, reason, evidence },
      });
      await supersedeApprovals(invoice, session.userId, "Duplicate resolution recorded. A separate finance approval of the valid copy is required.");
    }
    const [updated] = await database.update(invoiceDuplicateGroups).set({
      status: "resolved",
      effectiveCount: 1,
      memberCount: members.length,
      note: reason,
      resolvedBy: session.userId,
      resolvedAt: now,
      recordVersion: sql`${invoiceDuplicateGroups.recordVersion} + 1`,
      updatedAt: now,
    }).where(and(eq(invoiceDuplicateGroups.id, group.id), eq(invoiceDuplicateGroups.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await database.insert(invoiceDuplicateEvents).values({
      groupId: group.id,
      invoiceId: validId,
      actorId: session.userId,
      action: "resolved",
      reason,
      evidence,
      before: { status: group.status },
      after: { status: "resolved", valid_invoice_id: validId },
    });
    await noteChange("invoice_duplicate_group", group.id, "resolved", updated.recordVersion);
    const { syncFinanceExceptions } = await import("./controls");
    await syncFinanceExceptions(members.map((row) => row.id));
    return { ok: true as const, validInvoiceId: validId };
  });
}

/** Records a note while leaving the group unresolved (e.g. "awaiting Ossos confirmation"). */
export async function noteDuplicateGroup(session: Session, input: { groupId: string; expectedVersion: number; note: string }) {
  if (!hasGrant(session, "finance.duplicates", "resolve") && !hasGrant(session, "finance.exceptions", "assign")) return { ok: false as const, error: "Forbidden" };
  const note = input.note.trim();
  if (!note) return { ok: false as const, error: "Enter the note." };
  return withTenant(session, async () => {
    const database = currentDb();
    const [updated] = await database.update(invoiceDuplicateGroups).set({
      note,
      recordVersion: sql`${invoiceDuplicateGroups.recordVersion} + 1`,
      updatedAt: new Date(),
    }).where(and(eq(invoiceDuplicateGroups.id, input.groupId), eq(invoiceDuplicateGroups.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await database.insert(invoiceDuplicateEvents).values({ groupId: updated.id, actorId: session.userId, action: "note", reason: note, after: { status: updated.status } });
    return { ok: true as const };
  });
}

/** Reopens a resolved group: every copy returns to `active`, approvals on every copy are superseded, history is kept. */
export async function reopenDuplicateGroup(session: Session, input: { groupId: string; expectedVersion: number; reason: string }) {
  if (!hasGrant(session, "finance.duplicates", "resolve")) return { ok: false as const, error: "Forbidden" };
  const reason = input.reason.trim();
  if (reason.length < 10) return { ok: false as const, error: "Enter the reason for reopening (at least 10 characters)." };
  return withTenant(session, async () => {
    const database = currentDb();
    const [group] = await database.select().from(invoiceDuplicateGroups).where(eq(invoiceDuplicateGroups.id, input.groupId)).limit(1);
    if (!group) return { ok: false as const, error: "Duplicate group was not found." };
    if (group.recordVersion !== input.expectedVersion) return { ok: false as const, conflict: true, error: CONFLICT };
    if (group.status !== "resolved") return { ok: false as const, error: "Only a resolved group can be reopened." };
    const members = await database.select().from(salesInvoices)
      .where(and(eq(salesInvoices.department, group.department), eq(salesInvoices.invoiceNumber, group.invoiceNumber)));
    const now = new Date();
    for (const invoice of members) {
      await database.update(salesInvoices).set({
        disposition: "active",
        dispositionReason: "",
        dispositionEvidence: "",
        dispositionBy: null,
        dispositionAt: null,
        supersededByInvoiceId: null,
        recordVersion: sql`${salesInvoices.recordVersion} + 1`,
        updatedAt: now,
      }).where(eq(salesInvoices.id, invoice.id));
      await database.insert(invoiceDuplicateEvents).values({
        groupId: group.id,
        invoiceId: invoice.id,
        actorId: session.userId,
        action: "disposition:active",
        reason,
        before: { disposition: invoice.disposition, reason: invoice.dispositionReason, evidence: invoice.dispositionEvidence },
        after: { disposition: "active" },
      });
      await database.insert(auditEvents).values({ actorId: session.userId, action: "duplicate-reopened", entity: "sales_invoice", entityId: invoice.id, before: { disposition: invoice.disposition }, after: { disposition: "active", reason } });
      await supersedeApprovals(invoice, session.userId, "The duplicate group was reopened; the earlier approval no longer stands.");
    }
    const [updated] = await database.update(invoiceDuplicateGroups).set({
      status: "reopened",
      effectiveCount: members.length,
      note: reason,
      resolvedBy: null,
      resolvedAt: null,
      recordVersion: sql`${invoiceDuplicateGroups.recordVersion} + 1`,
      updatedAt: now,
    }).where(and(eq(invoiceDuplicateGroups.id, group.id), eq(invoiceDuplicateGroups.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await database.insert(invoiceDuplicateEvents).values({ groupId: group.id, actorId: session.userId, action: "reopened", reason, before: { status: "resolved" }, after: { status: "reopened" } });
    await noteChange("invoice_duplicate_group", group.id, "reopened", updated.recordVersion);
    const { syncFinanceExceptions } = await import("./controls");
    await syncFinanceExceptions(members.map((row) => row.id));
    return { ok: true as const };
  });
}

export type FinancialTotals = {
  imported: { invoices: number; amount: string; gp: string | null; gpComplete: number };
  excluded: { invoices: number; amount: string };
  blocked: { invoices: number; amount: string };
  eligible: { invoices: number; amount: string; gp: string | null };
  verified: { invoices: number; amount: string; gp: string | null };
  byDepartment: { department: string; imported: number; importedAmount: string; eligible: number; eligibleAmount: string; verified: number; verifiedAmount: string }[];
};

/**
 * Raw imported totals (every source row) vs eligible (not void/superseded and not in an unresolved group) vs verified
 * (explicitly finance-approved and eligible). These three numbers are intentionally never merged.
 */
export async function financialTotals(session: Session): Promise<FinancialTotals | null> {
  if (!hasGrant(session, "finance.invoices", "read")) return null;
  const seeGp = hasGrant(session, "finance.gross_profit", "read");
  return withTenant(session, async () => {
    const database = currentDb();
    const rows = await database.execute<{
      department: string; bucket: string; n: number; amount: string; gp: string | null; gp_complete: number;
    }>(sql`
      with base as (
        select i.department, i.amount, i.disposition, i.review_state, gp.result_numeric as gp,
               g.status as group_status
        from sales_invoices i
        left join current_calculations gp on gp.invoice_id = i.id and gp.field_key = 'calculated_gp'
        left join invoice_duplicate_groups g on g.organization_id = i.organization_id and g.department = i.department and g.invoice_number = i.invoice_number
        where i.organization_id = app_current_org()
      ), tagged as (
        select *,
          case
            when disposition in ('void', 'superseded') then 'excluded'
            when group_status is not null and group_status <> 'resolved' then 'blocked'
            when review_state = 'approved' then 'verified'
            else 'eligible'
          end as bucket
        from base
      )
      select department, bucket, count(*)::int as n, coalesce(sum(amount), 0)::text as amount,
             sum(gp)::text as gp, (count(gp))::int as gp_complete
      from tagged group by department, bucket
    `);
    const sum = (filter: (row: (typeof rows)[number]) => boolean) => {
      const picked = rows.filter(filter);
      const n = picked.reduce((total, row) => total + row.n, 0);
      const amount = picked.reduce((total, row) => total + Number(row.amount), 0).toFixed(4);
      const gpRows = picked.filter((row) => row.gp !== null);
      const gp = !seeGp ? null : gpRows.length ? gpRows.reduce((total, row) => total + Number(row.gp), 0).toFixed(4) : "0.0000";
      const gpComplete = picked.reduce((total, row) => total + row.gp_complete, 0);
      return { invoices: n, amount, gp, gpComplete };
    };
    const imported = sum(() => true);
    const excluded = sum((row) => row.bucket === "excluded");
    const blocked = sum((row) => row.bucket === "blocked");
    const eligible = sum((row) => row.bucket === "eligible" || row.bucket === "verified");
    const verified = sum((row) => row.bucket === "verified");
    const departments = [...new Set(rows.map((row) => row.department))].sort();
    return {
      imported,
      excluded: { invoices: excluded.invoices, amount: excluded.amount },
      blocked: { invoices: blocked.invoices, amount: blocked.amount },
      eligible: { invoices: eligible.invoices, amount: eligible.amount, gp: eligible.gp },
      verified: { invoices: verified.invoices, amount: verified.amount, gp: verified.gp },
      byDepartment: departments.map((department) => {
        const d = (bucket: (b: string) => boolean) => sum((row) => row.department === department && bucket(row.bucket));
        const all = d(() => true);
        const elig = d((b) => b === "eligible" || b === "verified");
        const ver = d((b) => b === "verified");
        return { department, imported: all.invoices, importedAmount: all.amount, eligible: elig.invoices, eligibleAmount: elig.amount, verified: ver.invoices, verifiedAmount: ver.amount };
      }),
    };
  });
}
