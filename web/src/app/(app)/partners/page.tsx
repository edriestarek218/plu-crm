import { redirect } from "next/navigation";
import { confirmPartnerStepAction, createPartnerCaseAction, partnerExceptionAction } from "@/app/marketing-actions";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { PARTNER_STEPS, STEP_LABELS, canConfirm, listPartnerCases } from "@/server/partners/control";

export default async function PartnersPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; view?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const rows = await listPartnerCases(session);
  if (!rows) redirect("/denied");
  const params = await searchParams;
  const view = params.view ?? "open";
  const shown = rows.filter((row) => view === "all" || (view === "closed" ? row.closed : view === "overdue" ? row.overdue : !row.closed));
  const canWrite = hasGrant(session, "partners.cases", "write");
  const canRaise = canWrite || PARTNER_STEPS.some((step) => canConfirm(session, step));
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Partner control</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Partner cases</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        One case per partner order, following the Partner Control sheet. Order coordination, finance handover and warehouse handover are confirmed by the role that owns each step; reconciliation comes last and must be confirmed by someone other than the finance confirmer. A case closes only when all four are in and no exception is open. It is due at the end of its month.
      </p>
      {params.error ? <p className="notice mt-4" data-tone="error">{params.error}</p> : null}
      {params.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      <section className="mt-5 grid gap-3 sm:grid-cols-4">
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Open</p><p className="mt-2 text-2xl text-leaf">{rows.filter((row) => !row.closed).length}</p></article>
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Overdue</p><p className="mt-2 text-2xl text-leaf">{rows.filter((row) => row.overdue).length}</p><p className="text-xs text-ink/55">Past month end, not closed</p></article>
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Open exceptions</p><p className="mt-2 text-2xl text-leaf">{rows.filter((row) => row.openException).length}</p></article>
        <article className="panel"><p className="text-xs uppercase tracking-[0.12em] text-ink/50">Closed</p><p className="mt-2 text-2xl text-leaf">{rows.filter((row) => row.closed).length}</p></article>
      </section>

      {canWrite ? (
        <details className="panel mt-5" open={rows.length === 0}>
          <summary className="cursor-pointer font-medium text-leaf">Open a partner case</summary>
          <form action={createPartnerCaseAction} className="form-grid mt-4">
            <label>Month<input type="month" name="month" required /></label>
            <label>Partner<input name="partner" required /></label>
            <label>Invoice / order no.<input name="invoiceRef" required /></label>
            <label>Lead ID<input name="leadRef" placeholder="Filled from the finance invoice when blank" /></label>
            <label>Partner item / gift<input name="partnerItem" /></label>
            <label>Evidence / reference<input name="evidence" /></label>
            <label className="sm:col-span-2">Notes<textarea name="notes" rows={2} /></label>
            <div><SubmitButton label="Open case" className="btn" /></div>
          </form>
        </details>
      ) : null}

      <form className="filter-bar mt-5" method="get">
        <label>Show
          <select name="view" defaultValue={view}>
            <option value="open">Open</option><option value="overdue">Overdue</option><option value="closed">Closed</option><option value="all">All</option>
          </select>
        </label>
        <button className="btn" type="submit">Filter</button>
        <span className="text-xs text-ink/55">{shown.length} of {rows.length}</span>
      </form>

      {shown.length === 0 ? <p className="empty-state mt-4">No partner cases in this view.</p> : (
        <div className="mt-4 overflow-x-auto">
          <table className="directory-table">
            <thead><tr><th>Case</th><th>Month</th><th>Partner</th><th>Invoice</th><th>Lead</th>{PARTNER_STEPS.map((step) => <th key={step}>{STEP_LABELS[step]}</th>)}<th>Exception</th><th>Due</th><th>State</th></tr></thead>
            <tbody>
              {shown.map((row) => {
                const done = { coordination: row.coordinationAt, finance: row.financeAt, warehouse: row.warehouseAt, reconciliation: row.reconciliationAt };
                return (
                  <tr key={row.id}>
                    <td>{row.caseNumber}</td>
                    <td>{row.month.slice(0, 7)}</td>
                    <td>{row.partner}{row.partnerItem ? <span className="block text-xs text-ink/55">{row.partnerItem}</span> : null}</td>
                    <td>{row.invoiceRef}</td>
                    <td>{row.leadRef || "—"}</td>
                    {PARTNER_STEPS.map((step) => (
                      <td key={step}>
                        {done[step] ? `Yes · ${done[step]!.toISOString().slice(0, 10)}` : step === "reconciliation" && !(done.coordination && done.finance && done.warehouse) ? "After the other three" : step === "reconciliation" && row.financeBy === session.userId ? "Another person confirms" : canConfirm(session, step) ? (
                          <form action={confirmPartnerStepAction}>
                            <input type="hidden" name="id" value={row.id} />
                            <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                            <input type="hidden" name="step" value={step} />
                            <SubmitButton label="Confirm" className="btn" />
                          </form>
                        ) : "Pending"}
                      </td>
                    ))}
                    <td>
                      {row.exception ? <span>{row.exception}{row.exceptionResolvedAt ? " (resolved)" : ""}</span> : "—"}
                      {row.openException && canWrite ? (
                        <form action={partnerExceptionAction} className="mt-1 flex gap-1">
                          <input type="hidden" name="id" value={row.id} />
                          <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                          <input type="hidden" name="resolve" value="yes" />
                          <input name="note" aria-label={`Resolution for ${row.caseNumber}`} placeholder="How it was resolved" required />
                          <SubmitButton label="Resolve" className="btn" />
                        </form>
                      ) : null}
                      {!row.openException && !row.closed && canRaise ? (
                        <form action={partnerExceptionAction} className="mt-1 flex gap-1">
                          <input type="hidden" name="id" value={row.id} />
                          <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                          <input name="exception" aria-label={`Exception for ${row.caseNumber}`} placeholder="Issue" required />
                          <SubmitButton label="Raise" className="btn" />
                        </form>
                      ) : null}
                    </td>
                    <td>{row.due}</td>
                    <td><span className="pill" data-priority={row.closed ? "low" : row.overdue ? "urgent" : "followup"}>{row.closed ? "Closed" : row.overdue ? "Overdue" : `${row.confirmations}/4`}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
