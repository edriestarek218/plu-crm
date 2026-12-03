import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { SubmitButton } from "@/components/submit-button";
import { rebuildReconciliationAction, resolveReconciliationAction } from "@/app/finance-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listReconciliation } from "@/server/finance/controls";

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const rows = await listReconciliation(session);
  if (!rows) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/reconciliation" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Reconciliation</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Automatic matching uses the department and the exact invoice reference. Customer names, similar amounts, and phone numbers are not match keys. Amounts compare as exact decimals. There is no rounding tolerance.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved. A large scan waits for the worker.</p> : null}
      {hasGrant(session, "finance.reconciliation", "write") ? (
        <form action={rebuildReconciliationAction} className="mt-4"><SubmitButton label="Scan expected invoices" pendingLabel="Queuing" /></form>
      ) : null}
      {rows.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No reconciliation cases are stored.</p> : null}
      <ul className="mt-6 grid gap-3">
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <p className="font-medium">{row.state} · {row.matchCount} exact match{row.matchCount === 1 ? "" : "es"}</p>
            <p className="text-ink/70">Basis {row.matchBasis}. Expected {row.expectedAmount ?? "blank"} · Imported {row.importedAmount ?? "blank"}</p>
            {hasGrant(session, "finance.reconciliation", "write") && row.state !== "resolved" ? (
              <form action={resolveReconciliationAction} className="mt-3 grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="caseId" value={row.id} />
                <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                <label className="grid gap-1">Invoice id for a manual link<input name="salesInvoiceId" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1">Notes<input name="notes" required className="rounded border border-line bg-white px-3 py-2" /></label>
                <SubmitButton label="Resolve" pendingLabel="Saving" />
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
