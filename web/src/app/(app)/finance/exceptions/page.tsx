import Link from "next/link";
import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { SubmitButton } from "@/components/submit-button";
import { assignExceptionAction, resolveExceptionAction } from "@/app/finance-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listExceptions } from "@/server/finance/controls";

const CATEGORIES = [
  "",
  "duplicate_invoice",
  "missing_lead_id",
  "incomplete_costs",
  "negative_gross_profit",
  "lead_id_mismatch",
  "revenue_mismatch",
  "missing_ososs_invoice",
] as const;

export default async function ExceptionsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; status?: string; category?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const statusFilter = params.status === "open" ? "open" : params.status;
  const rows = await listExceptions(session, { status: statusFilter, category: params.category });
  if (!rows) redirect("/denied");
  const visible = statusFilter === "open" ? rows.filter((row) => row.status === "open" || row.status === "reopened") : rows;

  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/exceptions" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Review queue · Exceptions</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Exceptions are automatic issues from invoice formulas and reconciliation (duplicate, missing lead, incomplete costs, negative GP, lead/amount mismatch, missing Ossos). Resolving an exception does not approve the invoice or rewrite source amounts.
      </p>
      <form className="mt-4 flex flex-wrap gap-2 text-sm">
        <select name="status" defaultValue={params.status ?? ""} className="rounded border border-line bg-white px-3 py-2" aria-label="Status filter">
          <option value="">Any status</option>
          <option value="open">Open / reopened</option>
          <option value="resolved">Resolved</option>
        </select>
        <select name="category" defaultValue={params.category ?? ""} className="rounded border border-line bg-white px-3 py-2" aria-label="Category filter">
          {CATEGORIES.map((item) => (
            <option key={item || "all"} value={item}>
              {item || "Any category"}
            </option>
          ))}
        </select>
        <button type="submit" className="rounded-md bg-leaf px-3 py-2 text-white">
          Apply filters
        </button>
        <Link href="/finance/exceptions" className="rounded-md border border-line bg-white px-3 py-2">
          Reset
        </Link>
      </form>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved. Invoice approval state was not changed.</p> : null}
      {visible.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No finance exceptions match these filters.</p> : null}
      <ul className="mt-6 grid gap-3">
        {visible.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium">
                  {row.category} · {row.status}
                </p>
                <p className="text-ink/70">
                  Rule {row.sourceRule} · detected {row.detectedAt.toISOString()}
                  {row.invoiceNumber ? ` · ${row.department} ${row.invoiceNumber}` : ""}
                  {row.expectedReference ? ` · expected ${row.expectedReference}` : ""}
                </p>
                {row.leadId ? <p className="text-ink/60">Lead {row.leadId}</p> : null}
              </div>
              {row.invoiceId ? (
                <Link href={`/finance/invoices/${row.invoiceId}`} className="rounded border border-line bg-white px-2 py-1 text-xs text-leaf">
                  Open invoice
                </Link>
              ) : (
                <Link href="/finance/reconciliation?state=missing" className="rounded border border-line bg-white px-2 py-1 text-xs text-leaf">
                  Open reconciliation
                </Link>
              )}
            </div>
            {row.resolutionNotes ? <p className="mt-1">{row.resolutionNotes}</p> : null}
            {hasGrant(session, "finance.exceptions", "resolve") ? (
              <form action={resolveExceptionAction} className="mt-3 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                <label className="grid gap-1">
                  Notes
                  <input name="notes" className="rounded border border-line bg-white px-3 py-2" required />
                </label>
                <SubmitButton label={row.status === "resolved" ? "Reopen" : "Resolve"} pendingLabel="Saving" />
                {row.status === "resolved" ? <input type="hidden" name="reopen" value="1" /> : null}
              </form>
            ) : null}
            {hasGrant(session, "finance.exceptions", "assign") && row.status !== "resolved" ? (
              <form action={assignExceptionAction} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                <label className="grid gap-1">
                  Assignee id
                  <input name="assignee" defaultValue={row.assignedTo ?? ""} className="rounded border border-line bg-white px-3 py-2" />
                </label>
                <SubmitButton label="Assign" pendingLabel="Assigning" />
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
