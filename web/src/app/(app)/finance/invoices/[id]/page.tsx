import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import { saveCostsAction } from "@/app/actions";
import { reviewInvoiceAction } from "@/app/finance-actions";
import { DirtyWatcher } from "@/components/dirty-watcher";
import { FinanceNav } from "@/components/finance-nav";
import { IdempotencyField } from "@/components/idempotency-field";
import { SubmitButton } from "@/components/submit-button";
import { formatDecimal } from "@/lib/format";
import { hasGrant } from "@/server/access";
import { canSeeFinance, getSession } from "@/server/auth";
import { listApprovals, listExceptions } from "@/server/finance/controls";
import { approvalEligibility } from "@/server/finance/duplicates";
import { getInvoiceDetail } from "@/server/invoices";
import { withTenant } from "@/server/tenant";

export default async function InvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; saved?: string; from?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSeeFinance(session)) redirect("/denied");
  const { id } = await params;
  const query = await searchParams;
  const detail = await getInvoiceDetail(session, id);
  if (!detail) notFound();
  const invoice = detail.invoice;
  const seeGp = hasGrant(session, "finance.gross_profit", "read");
  const seeCosts = hasGrant(session, "finance.costs", "read");
  const canEditCosts = hasGrant(session, "finance.costs", "write");
  const exceptions = (await listExceptions(session, {}))?.filter((row) => row.invoiceId === id) ?? [];
  const approvals = (await listApprovals(session, id)) ?? [];
  const backHref = query.from ? decodeURIComponent(query.from) : "/finance/invoices";
  const gp = detail.summary?.calculatedGp ?? detail.calculations.find((row) => row.fieldKey === "calculated_gp")?.resultNumeric ?? null;
  const status = detail.summary?.exceptionStatus ?? detail.calculations.find((row) => row.fieldKey === "exception_status")?.resultText ?? null;
  const dup = detail.summary?.duplicateCount ?? detail.calculations.find((row) => row.fieldKey === "duplicate_count")?.resultNumeric ?? null;
  const eligibility = await withTenant(session, () => approvalEligibility(invoice));

  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/invoices" />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-ink/50">Invoice detail</p>
          <h1 className="font-[family-name:var(--font-display)] text-3xl text-leaf">
            {invoice.invoiceNumber} · {invoice.department}
          </h1>
          <p className="mt-1 text-sm text-ink/70">
            Review state {invoice.reviewState} · status {status ?? "not calculated"} · version {invoice.recordVersion}
          </p>
        </div>
        <Link href={backHref} className="rounded-md border border-line bg-white px-3 py-2 text-sm">
          Back to ledger
        </Link>
      </div>
      {query.error ? <p className="mb-3 rounded-md bg-white px-3 py-2 text-sm text-danger">{query.error}</p> : null}
      {query.saved ? <p className="mb-3 text-sm text-leaf-deep">Saved.</p> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border border-line bg-porcelain p-4 text-sm">
          <h2 className="text-base font-medium text-leaf">Invoice information</h2>
          <dl className="mt-3 grid gap-2">
            <Row label="Invoice number" value={invoice.invoiceNumber} />
            <Row
              label="Lead ID"
              value={
                invoice.crmLeadId && hasGrant(session, "crm.leads", "read") ? (
                  <Link className="text-leaf underline" href={`/crm/leads/${invoice.crmLeadId}`}>
                    {invoice.leadId ?? "—"}
                  </Link>
                ) : (
                  invoice.leadId ?? "—"
                )
              }
            />
            <Row label="Department" value={invoice.department} />
            <Row label="Order date" value={invoice.orderDate ?? "—"} />
            <Row label="Ossos customer ID" value={invoice.osossCustomerId ?? "—"} />
            <Row label="Import batch" value={invoice.importBatchId ?? "—"} />
            <Row label="Source sheet / row" value={`${invoice.sourceSheet || "—"} / ${invoice.sourceRow ?? "—"}`} />
            <Row label="Financial completion" value={invoice.financialCompletionOn ?? "Pending — no completion evidence recorded"} />
          </dl>
        </section>

        <section className="rounded-lg border border-line bg-porcelain p-4 text-sm">
          <h2 className="text-base font-medium text-leaf">Revenue breakdown</h2>
          <dl className="mt-3 grid gap-2">
            <Row label="Subtotal (imported)" value={formatDecimal(invoice.subtotal)} numeric />
            <Row label="Discount (imported)" value={formatDecimal(invoice.totalDiscount)} numeric />
            <Row label="Customer delivery charge" value={formatDecimal(invoice.deliveryCustomerCharge)} numeric />
            <Row label="Invoice amount" value={formatDecimal(invoice.amount)} numeric />
            <Row label="Ossos provisional net profit" value={seeCosts ? formatDecimal(invoice.osossProvisionalNetProfit) : "hidden"} numeric />
          </dl>
          <p className="mt-3 text-xs text-ink/55">Customer delivery charge is not actual delivery expense. Discounts are not deducted again in GP.</p>
        </section>

        <section className="rounded-lg border border-line bg-porcelain p-4 text-sm">
          <h2 className="text-base font-medium text-leaf">Cost breakdown & GP</h2>
          <dl className="mt-3 grid gap-2">
            <Row label="Materials & packaging (imported)" value={seeCosts ? formatDecimal(invoice.materialPackagingCost) : "hidden"} numeric />
            <Row label="Actual delivery expense (manual)" value={seeCosts ? formatDecimal(invoice.actualDeliveryExpense) : "hidden"} numeric />
            <Row label="Other direct expenses (manual)" value={seeCosts ? formatDecimal(invoice.otherDirectExpenses) : "hidden"} numeric />
            <Row label="Duplicate count (EQ-FIN-DUP-001, source level)" value={formatDecimal(dup)} numeric />
            <Row label="Effective duplicate count" value={String(eligibility.effectiveDuplicateCount)} numeric />
            <Row
              label="Duplicate disposition"
              value={
                <span>
                  {eligibility.disposition}
                  {invoice.dispositionReason ? ` · ${invoice.dispositionReason}` : ""}
                  {eligibility.groupStatus ? (
                    <>
                      {" · "}
                      <Link className="text-leaf underline" href="/finance/exceptions/duplicates?status=all">
                        group {eligibility.groupStatus}
                      </Link>
                    </>
                  ) : null}
                </span>
              }
            />
            <Row label="Approval eligibility" value={eligibility.eligible ? "Eligible" : `Blocked · ${eligibility.reason}`} />
            <Row label="Calculated GP" value={seeGp ? formatDecimal(gp) : "hidden"} numeric />
          </dl>
          {canEditCosts ? (
            <form action={saveCostsAction} className="mt-4 grid gap-2 sm:grid-cols-2">
              <DirtyWatcher />
              <input type="hidden" name="invoiceId" value={invoice.id} />
              <input type="hidden" name="expectedVersion" value={invoice.recordVersion} />
              <input type="hidden" name="returnTo" value={`/finance/invoices/${invoice.id}`} />
              <label className="grid gap-1">
                Actual delivery expense
                <input
                  name="actualDeliveryExpense"
                  defaultValue={formatDecimal(invoice.actualDeliveryExpense)}
                  className="rounded border border-line bg-white px-3 py-2 text-end"
                  dir="ltr"
                />
              </label>
              <label className="grid gap-1">
                Other direct expenses
                <input
                  name="otherDirectExpenses"
                  defaultValue={formatDecimal(invoice.otherDirectExpenses)}
                  className="rounded border border-line bg-white px-3 py-2 text-end"
                  dir="ltr"
                />
              </label>
              <p className="sm:col-span-2 text-xs text-ink/55">Leave blank when unknown. Zero is a valid cost and is not treated as missing.</p>
              <SubmitButton label="Save costs" pendingLabel="Saving" />
            </form>
          ) : null}
        </section>

        <section className="rounded-lg border border-line bg-porcelain p-4 text-sm">
          <h2 className="text-base font-medium text-leaf">Related exceptions</h2>
          {exceptions.length === 0 ? <p className="mt-2 text-ink/60">No open or historical exceptions linked to this invoice in the current list.</p> : null}
          <ul className="mt-2 grid gap-2">
            {exceptions.map((row) => (
              <li key={row.id} className="rounded border border-line bg-white px-3 py-2">
                {row.category} · {row.status} · {row.sourceRule}
              </li>
            ))}
          </ul>
          <h2 className="mt-6 text-base font-medium text-leaf">Approval history</h2>
          {approvals.length === 0 ? <p className="mt-2 text-ink/60">No approval events yet. READY or a match is not approval.</p> : null}
          <ul className="mt-2 grid gap-2">
            {approvals.map((item) => (
              <li key={item.id} className="rounded border border-line bg-white px-3 py-2">
                {item.createdAt.toISOString()} · {item.action} · v{item.recordVersion}
                {item.notes ? ` · ${item.notes}` : ""}
              </li>
            ))}
          </ul>
          {hasGrant(session, "finance.approval", "write") || hasGrant(session, "finance.review", "write") ? (
            <form action={reviewInvoiceAction} className="mt-4 grid gap-2">
              <IdempotencyField />
              <input type="hidden" name="invoiceId" value={invoice.id} />
              <input type="hidden" name="expectedVersion" value={invoice.recordVersion} />
              <label className="grid gap-1">
                Action
                <select name="action" className="rounded border border-line bg-white px-3 py-2">
                  <option value="review_completed">Finance review completed</option>
                  <option value="approved">Explicit financial approval</option>
                  <option value="rejected">Reject</option>
                  <option value="reopened">Reopen</option>
                </select>
              </label>
              <label className="grid gap-1">
                Notes
                <input name="notes" className="rounded border border-line bg-white px-3 py-2" />
              </label>
              <label className="grid gap-1">
                Reason for rejection or reopening
                <input name="reason" className="rounded border border-line bg-white px-3 py-2" />
              </label>
              <p className="text-xs text-ink/55">Financial completion date stays blank until operational/payment evidence is recorded. Approval does not invent a completion date.</p>
              <SubmitButton label="Record review" pendingLabel="Recording" />
            </form>
          ) : null}
        </section>
      </div>

      <section className="mt-4 rounded-lg border border-line bg-white p-4 text-sm">
        <h2 className="text-base font-medium text-leaf">Activity</h2>
        {detail.activity.length === 0 ? <p className="mt-2 text-ink/60">No audit events for this invoice.</p> : null}
        <ul className="mt-2 grid gap-2">
          {detail.activity.map((event) => (
            <li key={event.id} className="border-b border-line/60 py-2">
              {event.createdAt.toISOString()} · {event.action}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}

function Row({ label, value, numeric }: { label: string; value: ReactNode; numeric?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line/50 py-1">
      <dt className="text-ink/60">{label}</dt>
      <dd className={numeric ? "font-medium tabular-nums text-end" : "font-medium text-end"} dir={numeric ? "ltr" : undefined}>
        {value}
      </dd>
    </div>
  );
}
