import Link from "next/link";
import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { IdempotencyField } from "@/components/idempotency-field";
import { SubmitButton } from "@/components/submit-button";
import { reviewInvoiceAction } from "@/app/finance-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listApprovals } from "@/server/finance/controls";
import { listInvoices } from "@/server/invoices";

export default async function SignoffPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; review?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "finance.invoices", "read")) redirect("/denied");
  const params = await searchParams;
  const ledger = await listInvoices(session, { page: 1, sort: "invoice_number", dir: "asc" });
  const allRows = [...ledger.rows];
  for (let page = 2; page <= Math.min(ledger.pageCount, 8); page += 1) {
    const chunk = await listInvoices(session, { page, sort: "invoice_number", dir: "asc" });
    allRows.push(...chunk.rows);
  }
  const filtered = allRows.filter((row) => {
    if (params.review === "approved") return row.invoice.reviewState === "approved";
    if (params.review === "pending") {
      return row.invoice.reviewState === "awaiting_finance_review" || row.invoice.reviewState === "review_completed";
    }
    return true;
  });
  const approvals = await listApprovals(session);
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/signoff" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Finance signoff</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Approval is an explicit action. READY, match count of one, or a completed cost calculation does not approve the record.
        Financial completion date stays pending until delivery/payment evidence exists — it is never invented from the review clock.
      </p>
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <Link href="/finance/signoff" className={`rounded-md px-3 py-2 ${!params.review ? "bg-leaf text-white" : "border border-line bg-white"}`}>
          All loaded
        </Link>
        <Link href="/finance/signoff?review=pending" className={`rounded-md px-3 py-2 ${params.review === "pending" ? "bg-leaf text-white" : "border border-line bg-white"}`}>
          Pending
        </Link>
        <Link href="/finance/signoff?review=approved" className={`rounded-md px-3 py-2 ${params.review === "approved" ? "bg-leaf text-white" : "border border-line bg-white"}`}>
          Approved
        </Link>
      </div>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">The review was recorded.</p> : null}
      {filtered.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No invoices match this review filter.</p> : null}
      <ul className="mt-6 grid gap-3">
        {filtered.map((row) => (
          <li key={row.invoice.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium">
                  {row.invoice.invoiceNumber} · {row.invoice.department}
                </p>
                <p className="text-ink/70">
                  Review state {row.invoice.reviewState} · period {row.invoice.periodAssignment} · status {row.exceptionStatus ?? "not calculated"}
                </p>
                <p className="text-ink/70">
                  Calculated gross profit {hasGrant(session, "finance.gross_profit", "read") ? row.calculatedGp ?? "incomplete" : "hidden"}
                </p>
                <p className="text-ink/55">
                  Financial completion: {row.invoice.financialCompletionOn ?? "pending (no evidence recorded)"}
                </p>
              </div>
              <Link href={`/finance/invoices/${row.invoice.id}`} className="rounded border border-line bg-white px-2 py-1 text-xs text-leaf">
                Open details
              </Link>
            </div>
            {hasGrant(session, "finance.approval", "write") || hasGrant(session, "finance.review", "write") ? (
              <form action={reviewInvoiceAction} className="mt-3 grid gap-2 sm:grid-cols-2">
                <IdempotencyField />
                <input type="hidden" name="invoiceId" value={row.invoice.id} />
                <input type="hidden" name="expectedVersion" value={row.invoice.recordVersion} />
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
                <label className="grid gap-1 sm:col-span-2">
                  Reason for rejection or reopening
                  <input name="reason" className="rounded border border-line bg-white px-3 py-2" />
                </label>
                <SubmitButton label="Record review" pendingLabel="Recording" />
              </form>
            ) : null}
          </li>
        ))}
      </ul>
      <h2 className="mt-8 text-lg text-leaf">Approval history</h2>
      {approvals && approvals.length === 0 ? <p className="mt-2 text-sm text-ink/60">No approval events are stored.</p> : null}
      <ul className="mt-3 grid gap-2 text-sm">
        {approvals?.map((item) => (
          <li key={item.id}>
            {item.createdAt.toISOString()} · {item.action} · record version {item.recordVersion} · period {item.reportingPeriod ?? "pending approval"}
          </li>
        ))}
      </ul>
    </main>
  );
}
