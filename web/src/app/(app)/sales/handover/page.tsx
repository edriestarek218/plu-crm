import Link from "next/link";
import { redirect } from "next/navigation";
import { IdempotencyField } from "@/components/idempotency-field";
import { SalesNav } from "@/components/sales-nav";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listHandovers, salesOverview } from "@/server/sales/operations";
import { recordHandoverAction } from "@/app/sales-actions";
import { HandoverForm } from "./handover-form";

export default async function HandoverPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const overview = await salesOverview(session);
  const rows = await listHandovers(session);
  if (!overview || !rows) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <SalesNav current="/sales/handover" departments={overview.departments} />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Handover</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Handover tracks completion and the evidence attached to it. It does not move stock or confirm a payment. The structured brief (JD §4.4) goes from Sales to Operations, who accept it or return it with the gaps to fix.</p>
      {params.error ? <p className="mt-4 rounded border border-line bg-porcelain px-3 py-2 text-sm">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      {hasGrant(session, "sales.evidence", "write") ? (
        <section className="mt-6"><h2 className="mb-2 text-lg text-leaf">New structured handover</h2><HandoverForm departments={overview.departments} /></section>
      ) : null}
      {hasGrant(session, "sales.evidence", "write") ? (
        <details className="mt-6"><summary className="cursor-pointer text-sm text-leaf">Quick handover record (no form)</summary>
        <form action={recordHandoverAction} className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
          <IdempotencyField />
          <label className="grid gap-1 text-sm">Department<input name="department" list="sales-departments" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Lead ID<input name="leadId" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Status
            <select name="status" className="rounded border border-line bg-white px-3 py-2"><option value="pending">Pending</option><option value="complete">Complete</option></select>
          </label>
          <label className="grid gap-1 text-sm sm:col-span-2">Evidence<textarea name="note" className="min-h-20 rounded border border-line px-3 py-2" /></label>
          <div className="sm:col-span-2"><SubmitButton label="Save handover" /></div>
          <datalist id="sales-departments">{overview.departments.map((department) => <option key={department.id} value={department.name} />)}</datalist>
        </form>
        </details>
      ) : null}
      <ul className="mt-6 grid gap-3">
        {rows.length === 0 ? <li className="text-sm text-ink/60">No handover records in this view.</li> : rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            {row.formState ? (
              <p><Link className="text-leaf underline" href={`/sales/handover/${row.id}`}>{row.orderNumber || "Handover"}</Link> <span className="pill">{row.formState}</span>{row.returnCount ? <span className="text-ink/60"> · returned {row.returnCount}×</span> : null}</p>
            ) : <p className="text-leaf">{row.handoverStatus}</p>}
            <p className="mt-1">{row.formState ? row.service || "No service yet" : row.evidenceNote || "No evidence note"}</p>
            <p className="mt-1 text-ink/60">{row.department}</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
