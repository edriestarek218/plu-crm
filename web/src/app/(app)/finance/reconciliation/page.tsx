import Link from "next/link";
import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { SubmitButton } from "@/components/submit-button";
import { rebuildReconciliationAction, resolveReconciliationAction } from "@/app/finance-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listReconciliationDetailed } from "@/server/finance/controls";

const STATES = ["", "missing", "matched", "ambiguous", "lead_mismatch", "amount_mismatch", "resolved"] as const;

export default async function ReconciliationPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; saved?: string; state?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const rows = await listReconciliationDetailed(session, { state: params.state });
  if (!rows) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/reconciliation" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Reconciliation</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Matching uses department plus normalized invoice reference (leading # ignored). A successful match is not finance approval.
        Lead ID and amount are compared side by side when a unique match exists.
      </p>
      <form className="mt-4 flex flex-wrap gap-2 text-sm">
        <select name="state" defaultValue={params.state ?? ""} className="rounded border border-line bg-white px-3 py-2" aria-label="State filter">
          {STATES.map((item) => (
            <option key={item || "all"} value={item}>
              {item || "Any state"}
            </option>
          ))}
        </select>
        <button type="submit" className="rounded-md bg-leaf px-3 py-2 text-white">
          Apply filter
        </button>
        <Link href="/finance/reconciliation" className="rounded-md border border-line bg-white px-3 py-2">
          Reset
        </Link>
      </form>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved. A large scan waits for the worker.</p> : null}
      {hasGrant(session, "finance.reconciliation", "write") ? (
        <form action={rebuildReconciliationAction} className="mt-4">
          <SubmitButton label="Scan expected invoices" pendingLabel="Queuing" />
        </form>
      ) : null}
      {rows.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No reconciliation cases match these filters.</p> : null}
      <ul className="mt-6 grid gap-3">
        {rows.map(({ case: item, expected, invoice }) => (
          <li key={item.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-medium">
                  {item.state} · {item.matchCount} exact match{item.matchCount === 1 ? "" : "es"}
                </p>
                <p className="text-ink/70">
                  {expected.department} · expected {expected.expectedReference}
                  {invoice ? ` · Ossos ${invoice.invoiceNumber}` : ""}
                </p>
              </div>
              {invoice ? (
                <Link href={`/finance/invoices/${invoice.id}`} className="rounded border border-line bg-white px-2 py-1 text-xs text-leaf">
                  Open invoice
                </Link>
              ) : null}
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded border border-line bg-white px-3 py-2">
                <p className="text-xs uppercase text-ink/50">Expected (Sales)</p>
                <p>Lead {expected.leadReference || "—"}</p>
                <p dir="ltr">Amount {expected.expectedAmount ?? "blank"}</p>
              </div>
              <div className="rounded border border-line bg-white px-3 py-2">
                <p className="text-xs uppercase text-ink/50">Actual (Ossos)</p>
                <p>Lead {invoice?.leadId || "—"}</p>
                <p dir="ltr">Amount {item.importedAmount ?? "blank"}</p>
              </div>
            </div>
            {hasGrant(session, "finance.reconciliation", "write") && item.state !== "resolved" ? (
              <form action={resolveReconciliationAction} className="mt-3 grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="caseId" value={item.id} />
                <input type="hidden" name="expectedVersion" value={item.recordVersion} />
                <label className="grid gap-1">
                  Invoice id for a manual link
                  <input name="salesInvoiceId" defaultValue={item.salesInvoiceId ?? ""} className="rounded border border-line bg-white px-3 py-2" />
                </label>
                <label className="grid gap-1">
                  Notes
                  <input name="notes" required className="rounded border border-line bg-white px-3 py-2" />
                </label>
                <SubmitButton label="Resolve case" pendingLabel="Saving" />
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
