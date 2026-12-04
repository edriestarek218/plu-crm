import { redirect } from "next/navigation";
import { IdempotencyField } from "@/components/idempotency-field";
import { SalesNav } from "@/components/sales-nav";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listEvidence, salesOverview } from "@/server/sales/operations";
import { recordEvidenceAction, reviewEvidenceAction } from "@/app/sales-actions";

const TYPES = [
  ["sales_responsibility", "Sales responsibility"],
  ["handover", "Handover"],
  ["google_review_link", "Google review link"],
  ["client_requirement", "Client requirement"],
  ["follow_up", "Follow-up"],
  ["manager_review", "Manager review"],
];

export default async function EvidencePage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const overview = await salesOverview(session);
  const rows = await listEvidence(session);
  if (!overview || !rows) redirect("/denied");
  const canWrite = hasGrant(session, "sales.evidence", "write");
  const canReview = hasGrant(session, "crm.leads", "department") || hasGrant(session, "crm.leads", "tenant") || hasGrant(session, "sales.targets", "write");
  return (
    <main className="mx-auto max-w-5xl">
      <SalesNav current="/sales/evidence" departments={overview.departments} />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Operational evidence</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Evidence records what happened. It does not calculate an accuracy score, a reward, or a payroll amount.</p>
      {params.error ? <p className="mt-4 rounded border border-line bg-porcelain px-3 py-2 text-sm">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      {canWrite ? (
        <form action={recordEvidenceAction} className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
          <IdempotencyField />
          <label className="grid gap-1 text-sm">Type
            <select name="evidenceType" className="rounded border border-line bg-white px-3 py-2">{TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm">Department<input name="department" list="sales-departments" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Lead ID<input name="leadId" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm sm:col-span-2">Notes<textarea name="notes" className="min-h-20 rounded border border-line px-3 py-2" /></label>
          <div className="sm:col-span-2"><SubmitButton label="Save evidence" /></div>
          <datalist id="sales-departments">{overview.departments.map((department) => <option key={department.id} value={department.name} />)}</datalist>
        </form>
      ) : null}
      <ul className="mt-6 grid gap-3">
        {rows.length === 0 ? <li className="text-sm text-ink/60">No evidence in this view.</li> : rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <p className="text-leaf">{TYPES.find(([value]) => value === row.evidenceType)?.[1] ?? row.evidenceType}</p>
            <p className="mt-1">{row.notes || "No note"}</p>
            <p className="mt-1 text-ink/60">{row.department} · {row.reviewOutcome || "Not reviewed"}</p>
            {canWrite && canReview ? (
              <form action={reviewEvidenceAction} className="mt-3 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                <label className="grid gap-1">Outcome<input name="outcome" required className="rounded border border-line px-3 py-2" /></label>
                <SubmitButton label="Record review" />
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
