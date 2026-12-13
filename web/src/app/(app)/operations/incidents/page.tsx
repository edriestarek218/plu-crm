import { redirect } from "next/navigation";
import { recordIncidentAction, verifyIncidentAction } from "@/app/performance-actions";
import { OperationsNav } from "@/components/operations-nav";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { INCIDENT_TYPES, SEVERITIES, listIncidents, operationsOverview } from "@/server/operations/control";

function YesNo({ name, label }: { name: string; label: string }) {
  return (
    <label>{label}
      <select name={name} defaultValue="">
        <option value="">Not decided</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </label>
  );
}

function flag(value: boolean | null) {
  return value === null ? "—" : value ? "Yes" : "No";
}

export default async function IncidentsPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; severity?: string; status?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const rows = await listIncidents(session);
  const overview = await operationsOverview(session);
  if (!rows || !overview) redirect("/denied");
  const params = await searchParams;
  const filtered = rows.filter((row) => (!params.severity || row.severity === params.severity) && (!params.status || (params.status === "unverified" ? !row.managerVerified : params.status === "exception" ? row.countsAsException : true)));
  const canVerify = hasGrant(session, "operations.incidents", "verify");
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Operations</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Operational incident log</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Same rules as the workbook: the KPI cap is 100% for Minor, 70% for Major and 0% for Critical, and only applies when the incident is both preventable and substantiated. It counts as a KPI exception only after a manager verifies it.
      </p>
      <div className="mt-5"><OperationsNav current="/operations/incidents" /></div>
      {params.error ? <p className="notice mb-4" data-tone="error">{params.error}</p> : null}
      {params.saved ? <p className="notice mb-4" data-tone="ok">Saved.</p> : null}

      {hasGrant(session, "operations.incidents", "write") ? (
        <details className="panel" open={rows.length === 0}>
          <summary className="cursor-pointer font-medium text-leaf">Log an incident</summary>
          <form action={recordIncidentAction} className="form-grid mt-4">
            <label>Incident date<input type="date" name="incidentDate" required /></label>
            <label>Lead ID / event no.<input name="leadRef" /></label>
            <label>Department
              <select name="department" defaultValue=""><option value="">—</option>{overview.departments.map((name) => <option key={name} value={name}>{name}</option>)}</select>
            </label>
            <label>Responsible person
              <select name="responsibleEmployeeId" defaultValue=""><option value="">—</option>{overview.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
            </label>
            <label>Incident type
              <select name="incidentType" required defaultValue="">{[<option key="" value="" disabled>Choose</option>, ...INCIDENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)]}</select>
            </label>
            <label>Severity
              <select name="severity" required defaultValue="">{[<option key="" value="" disabled>Choose</option>, ...SEVERITIES.map((severity) => <option key={severity} value={severity}>{severity}</option>)]}</select>
            </label>
            <YesNo name="preventable" label="Preventable?" />
            <YesNo name="substantiated" label="Substantiated?" />
            <YesNo name="clientComplaint" label="Client complaint?" />
            <YesNo name="financialImpact" label="Refund / financial impact?" />
            <label className="sm:col-span-2">Notes / resolution<textarea name="notes" rows={2} /></label>
            <div><SubmitButton label="Save incident" className="btn" /></div>
          </form>
        </details>
      ) : null}

      <form className="filter-bar mt-5" method="get">
        <label>Severity
          <select name="severity" defaultValue={params.severity ?? ""}><option value="">All</option>{SEVERITIES.map((severity) => <option key={severity} value={severity}>{severity}</option>)}</select>
        </label>
        <label>Status
          <select name="status" defaultValue={params.status ?? ""}><option value="">All</option><option value="unverified">Awaiting verification</option><option value="exception">KPI exceptions</option></select>
        </label>
        <button className="btn" type="submit">Filter</button>
        <span className="text-xs text-ink/55">{filtered.length} of {rows.length}</span>
      </form>

      {filtered.length === 0 ? <p className="empty-state mt-4">No incidents in this view.</p> : (
        <div className="mt-4 overflow-x-auto">
          <table className="directory-table">
            <thead><tr><th>ID</th><th>Date</th><th>KPI month</th><th>Lead / event</th><th>Responsible</th><th>Type</th><th>Severity</th><th>Preventable</th><th>Substantiated</th><th>KPI cap</th><th>Exception</th><th>Verified</th></tr></thead>
            <tbody>
              {filtered.map((row) => (
                <tr key={row.id}>
                  <td>{row.incidentNumber}</td>
                  <td>{row.incidentDate}</td>
                  <td>{row.kpiMonth.slice(0, 7)}</td>
                  <td>{row.leadRef || "—"}</td>
                  <td>{row.responsible || "—"}</td>
                  <td>{row.incidentType}</td>
                  <td><span className="pill" data-priority={row.severity === "Critical" ? "urgent" : row.severity === "Major" ? "followup" : "low"}>{row.severity}</span></td>
                  <td>{flag(row.preventable)}</td>
                  <td>{flag(row.substantiated)}</td>
                  <td>{row.kpiCap === null ? "—" : `${row.kpiCap}%`}</td>
                  <td>{row.countsAsException ? "Yes" : "No"}</td>
                  <td>
                    {row.managerVerified ? "Yes" : canVerify && row.createdBy !== session.userId ? (
                      <form action={verifyIncidentAction} className="flex gap-1">
                        <input type="hidden" name="id" value={row.id} />
                        <input type="hidden" name="expectedVersion" value={row.recordVersion} />
                        <input type="hidden" name="verified" value="yes" />
                        <SubmitButton label="Verify" className="btn" />
                      </form>
                    ) : "No"}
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
