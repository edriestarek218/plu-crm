import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { IdempotencyField } from "@/components/idempotency-field";
import { SubmitButton } from "@/components/submit-button";
import { reviewInvoiceAction } from "@/app/finance-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listApprovals } from "@/server/finance/controls";
import { listInvoices } from "@/server/invoices";

export default async function SignoffPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "finance.invoices", "read")) redirect("/denied");
  const params = await searchParams;
  const ledger = await listInvoices(session, { page: 1 });
  const approvals = await listApprovals(session);
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/signoff" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Finance signoff</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Approval is an explicit action. A present value, a match count of one, or a ready calculation does not approve the record. Reporting-period assignment stays pending because the day-25 payroll label conflicts with the financial completion date rule. Payroll is not calculated here.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">The review was recorded.</p> : null}
      {ledger.rows.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No invoices are waiting in this organization.</p> : null}
      <ul className="mt-6 grid gap-3">
        {ledger.rows.map((row) => (
          <li key={row.invoice.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <p className="font-medium">{row.invoice.invoiceNumber} · {row.invoice.department}</p>
            <p className="text-ink/70">Review state {row.invoice.reviewState} · period {row.invoice.periodAssignment} · status {row.exceptionStatus ?? "not calculated"}</p>
            <p className="text-ink/70">Calculated gross profit {hasGrant(session, "finance.gross_profit", "read") ? row.calculatedGp ?? "incomplete" : "hidden"}</p>
            {hasGrant(session, "finance.approval", "write") || hasGrant(session, "finance.review", "write") ? (
              <form action={reviewInvoiceAction} className="mt-3 grid gap-2 sm:grid-cols-2">
                <IdempotencyField />
                <input type="hidden" name="invoiceId" value={row.invoice.id} />
                <input type="hidden" name="expectedVersion" value={row.invoice.recordVersion} />
                <label className="grid gap-1">Action
                  <select name="action" className="rounded border border-line bg-white px-3 py-2">
                    <option value="review_completed">Finance review completed</option>
                    <option value="approved">Explicit financial approval</option>
                    <option value="rejected">Reject</option>
                    <option value="reopened">Reopen</option>
                  </select>
                </label>
                <label className="grid gap-1">Notes<input name="notes" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 sm:col-span-2">Reason for rejection or reopening<input name="reason" className="rounded border border-line bg-white px-3 py-2" /></label>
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
          <li key={item.id}>{item.createdAt.toISOString()} · {item.action} · record version {item.recordVersion} · period {item.reportingPeriod ?? "pending approval"}</li>
        ))}
      </ul>
    </main>
  );
}
