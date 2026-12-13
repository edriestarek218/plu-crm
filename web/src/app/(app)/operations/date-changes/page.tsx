import { redirect } from "next/navigation";
import { decideDateChangeAction, requestDateChangeAction } from "@/app/performance-actions";
import { OperationsNav } from "@/components/operations-nav";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listDateChanges } from "@/server/operations/control";

function tone(status: string) {
  if (status.startsWith("CONFIRMED")) return "active";
  if (status.startsWith("BLOCKED") || status.startsWith("REJECTED")) return "blocked";
  return "draft";
}

export default async function DateChangesPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const rows = await listDateChanges(session);
  if (!rows) redirect("/denied");
  const params = await searchParams;
  const canDecide = hasGrant(session, "operations.date_changes", "approve");
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Operations</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Event date change control</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        A new date is checked against won events and confirmed changes. A conflict blocks confirmation. A change is confirmed only when it is approved, the calendar is updated, and the final date matches the requested date.
      </p>
      <div className="mt-5"><OperationsNav current="/operations/date-changes" /></div>
      {params.error ? <p className="notice mb-4" data-tone="error">{params.error}</p> : null}
      {params.saved ? <p className="notice mb-4" data-tone="ok">Saved.</p> : null}

      {hasGrant(session, "operations.date_changes", "write") ? (
        <details className="panel" open={rows.length === 0}>
          <summary className="cursor-pointer font-medium text-leaf">Request a date change</summary>
          <form action={requestDateChangeAction} className="form-grid mt-4">
            <label>Lead ID / event no.<input name="leadRef" required /></label>
            <label>Department<input name="department" placeholder="Events" /></label>
            <label>Current event date<input type="date" name="currentEventDate" /></label>
            <label>Requested new date<input type="date" name="requestedDate" required /></label>
            <label className="sm:col-span-2">Client request evidence<textarea name="clientEvidence" rows={2} required placeholder="Where the client asked for the change (message, call note, reference)" /></label>
            <label className="sm:col-span-2">Notes<textarea name="notes" rows={2} /></label>
            <div><SubmitButton label="Submit request" className="btn" /></div>
          </form>
        </details>
      ) : null}

      {rows.length === 0 ? <p className="empty-state mt-4">No date change requests.</p> : (
        <div className="mt-5 overflow-x-auto">
          <table className="directory-table">
            <thead><tr><th>Change</th><th>Lead / event</th><th>Requested</th><th>Current date</th><th>New date</th><th>Availability</th><th>Status</th><th>Final date</th><th>Decision</th></tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.changeNumber}</td>
                  <td>{row.leadRef}</td>
                  <td>{row.requestDate}</td>
                  <td>{row.currentEventDate ?? "—"}</td>
                  <td>{row.requestedDate}</td>
                  <td>{row.availability}{row.conflicts ? <small className="block text-ink/55">{row.conflicts} conflict(s)</small> : null}</td>
                  <td><span className="pill" data-status={tone(row.status)}>{row.status}</span></td>
                  <td>{row.finalDate ?? "—"}</td>
                  <td>
                    {canDecide && row.createdBy !== session.userId && row.approved === null ? (
                      <form action={decideDateChangeAction} className="grid gap-1">
                        <input type="hidden" name="id" value={row.id} />
                        <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                        <select name="approved" aria-label="Decision" defaultValue="yes" className="rounded border border-line bg-white px-2 py-1 text-sm"><option value="yes">Approve</option><option value="no">Reject</option></select>
                        <label className="text-xs"><input type="checkbox" name="calendarUpdated" value="yes" /> Calendar updated</label>
                        <input type="date" name="finalDate" defaultValue={row.requestedDate} aria-label="Final confirmed date" className="rounded border border-line px-2 py-1 text-sm" />
                        <SubmitButton label="Save decision" className="btn" />
                        {row.conflicts > 0 ? <small className="text-red-800">Only rejection is possible while the date conflicts.</small> : null}
                      </form>
                    ) : row.approved === null ? "Awaiting approver" : row.approved ? "Approved" : "Rejected"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
