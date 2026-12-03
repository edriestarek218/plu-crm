import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { SubmitButton } from "@/components/submit-button";
import { assignExceptionAction, resolveExceptionAction } from "@/app/finance-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listExceptions } from "@/server/finance/controls";

export default async function ExceptionsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; status?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const rows = await listExceptions(session, { status: params.status });
  if (!rows) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/exceptions" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Finance exceptions</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Each open issue is its own record. The single review-status label on an invoice is only the published priority. Resolving a record keeps its history. Severity is “review” because the source HIGH and CHECK values were not recovered.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      {rows.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No finance exceptions are stored.</p> : null}
      <ul className="mt-6 grid gap-3">
        {rows.map((row) => (
          <li key={row.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <p className="font-medium">{row.category} · {row.status}</p>
            <p className="text-ink/70">Rule {row.sourceRule} · detected {row.detectedAt.toISOString()}</p>
            {row.resolutionNotes ? <p className="mt-1">{row.resolutionNotes}</p> : null}
            {hasGrant(session, "finance.exceptions", "resolve") ? (
              <form action={resolveExceptionAction} className="mt-3 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                <label className="grid gap-1">Notes<input name="notes" className="rounded border border-line bg-white px-3 py-2" required /></label>
                <SubmitButton label={row.status === "resolved" ? "Reopen" : "Resolve"} pendingLabel="Saving" />
                {row.status === "resolved" ? <input type="hidden" name="reopen" value="1" /> : null}
              </form>
            ) : null}
            {hasGrant(session, "finance.exceptions", "assign") && row.status !== "resolved" ? (
              <form action={assignExceptionAction} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                <label className="grid gap-1">Assignee id<input name="assignee" defaultValue={row.assignedTo ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
                <SubmitButton label="Assign" pendingLabel="Assigning" />
              </form>
            ) : null}
          </li>
        ))}
      </ul>
    </main>
  );
}
