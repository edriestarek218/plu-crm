import Link from "next/link";
import { redirect } from "next/navigation";
import { markLeadQualifiedAction } from "@/app/customer-data-actions";
import { archiveLeadAction, createTaskAction, moveLeadStageAction, recordFollowUpAction, saveLeadCustomAction, updateLeadAction } from "@/app/crm-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { documentsForLead } from "@/server/crm/documents";
import { getLead, leadChoices } from "@/server/crm/leads";
import { followUpsForLead, tasksForLead } from "@/server/crm/work";
import { LinkedFiles } from "@/components/linked-files";

const TABS = [["overview", "Overview"], ["stage", "Stage"], ["followups", "Follow-ups"], ["tasks", "Tasks"], ["activity", "Activity"], ["references", "References"]] as const;

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const query = await searchParams;
  const [detail, choices, followUps, taskRows, documents] = await Promise.all([
    getLead(session, id),
    leadChoices(session),
    followUpsForLead(session, id),
    tasksForLead(session, id),
    documentsForLead(session, id),
  ]);
  if (!detail) redirect("/denied");
  const tab = TABS.some(([key]) => key === query.tab) ? query.tab : "overview";
  const { lead } = detail;
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">{lead.businessNumber}</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{lead.title}</h1>
      <p className="mt-2 text-sm text-ink/70">{detail.pipelineName} · {detail.stageName} · {lead.status}</p>
      <p className="mt-1 text-sm"><Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/customers/${lead.customerId}`}>{detail.customerName}</Link></p>
      <p className="mt-1 text-sm text-ink/70">
        Probability {detail.probability != null ? `${detail.probability}%${lead.probability == null ? " (stage default)" : ""}` : "not set"} · Weighted value {detail.weighted ?? "not available"}
        {" · "}{lead.qualifiedAt ? `Qualified ${lead.qualifiedAt.toISOString().slice(0, 10)}` : "Not marked qualified"}
      </p>
      {!lead.qualifiedAt && !lead.archivedAt && hasGrant(session, "crm.leads", "write") ? (
        <form action={markLeadQualifiedAction} className="mt-2"><input type="hidden" name="id" value={lead.id} /><button className="rounded border border-line px-3 py-1 text-sm" type="submit">Mark as qualified</button></form>
      ) : null}
      {detail.nextAction ? <p className="mt-4 rounded border border-gold/60 bg-porcelain px-3 py-2 text-sm">{detail.nextAction}</p> : null}
      {query.error ? <p className="mt-4 text-sm text-red-800">{query.error}</p> : null}
      {query.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      <nav className="mt-6 flex flex-wrap gap-2 text-sm" aria-label="Lead sections">
        {TABS.map(([key, label]) => <Link key={key} href={`/crm/leads/${lead.id}?tab=${key}`} className={`rounded-full border px-3 py-1 ${tab === key ? "border-leaf bg-leaf text-white" : "border-line bg-porcelain"}`}>{label}</Link>)}
      </nav>
      <section className="mt-6">
        {tab === "overview" ? (
          <div className="grid gap-6">
          {hasGrant(session, "crm.leads", "write") ? (
          <form action={updateLeadAction} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={lead.id} />
            <input type="hidden" name="expectedVersion" value={lead.recordVersion} />
            <input type="hidden" name="customerId" value={lead.customerId} />
            <label className="grid gap-1 text-sm sm:col-span-2">Title<input name="title" required defaultValue={lead.title} className="rounded border border-line bg-white px-3 py-2" /></label>
            <label className="grid gap-1 text-sm sm:col-span-2">Description<textarea name="description" defaultValue={lead.description} className="min-h-20 rounded border border-line bg-white px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Source<input name="source" defaultValue={lead.source} className="rounded border border-line bg-white px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Imported lead ID<input name="importedLeadId" defaultValue={lead.importedLeadId ?? ""} readOnly className="rounded border border-line bg-paper px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Assigned employee
              <select name="assignedEmployeeId" defaultValue={lead.assignedEmployeeId ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Unassigned</option>{choices.employees.map((person) => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select>
            </label>
            <label className="grid gap-1 text-sm">Department
              <select name="departmentId" defaultValue={lead.departmentId ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">None</option>{choices.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
            </label>
            <label className="grid gap-1 text-sm">Estimated value<input name="estimatedValue" defaultValue={lead.estimatedValue ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Probability % (blank uses the stage default)<input name="probability" inputMode="decimal" defaultValue={lead.probability ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Currency<input name="currency" defaultValue={lead.currency} className="rounded border border-line bg-white px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Expected close<input type="date" name="expectedClose" defaultValue={lead.expectedClose ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
            <label className="grid gap-1 text-sm">Next follow-up<input type="date" name="nextFollowUp" defaultValue={lead.nextFollowUp ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
            <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Save lead</button>
          </form>
          ) : <p className="text-sm">{lead.description}</p>}
          {detail.custom.length ? (
            <div className="grid gap-3">
              <h2 className="text-lg text-leaf">Custom fields</h2>
              {detail.custom.map((item) => (
                <form key={item.field.id} action={saveLeadCustomAction} className="grid gap-2 sm:grid-cols-[12rem_1fr_auto] sm:items-center">
                  <input type="hidden" name="id" value={lead.id} />
                  <input type="hidden" name="fieldId" value={item.field.id} />
                  <input type="hidden" name="expectedVersion" value={item.version} />
                  <label className="text-sm" htmlFor={item.field.id}>{item.field.label}</label>
                  <input id={item.field.id} name="value" defaultValue={item.value} className="rounded border border-line bg-white px-3 py-2 text-sm" />
                  {hasGrant(session, "crm.leads", "write") ? <button className="rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Save</button> : null}
                </form>
              ))}
            </div>
          ) : null}
          </div>
        ) : null}
        {tab === "stage" ? (
          <div className="grid gap-4">
            <ol className="grid gap-2 text-sm">
              {detail.history.map((event) => <li key={event.id}>{event.createdAt.toISOString().slice(0, 16).replace("T", " ")} · {event.reason}</li>)}
            </ol>
            {hasGrant(session, "crm.leads", "write") ? (
              <form action={moveLeadStageAction} className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="id" value={lead.id} />
                <input type="hidden" name="expectedVersion" value={lead.recordVersion} />
                <input type="hidden" name="return" value={`/crm/leads/${lead.id}?tab=stage`} />
                <label className="grid gap-1 text-sm">Stage
                  <select name="stageId" defaultValue={lead.stageId} className="rounded border border-line bg-white px-3 py-2">{detail.stages.map((stage) => <option key={stage.id} value={stage.id}>{stage.name}</option>)}</select>
                </label>
                <label className="grid gap-1 text-sm">Reason<input name="reason" className="rounded border border-line bg-white px-3 py-2" /></label>
                <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Move stage</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {tab === "followups" ? (
          <div className="grid gap-4">
            <ol className="grid gap-3">
              {followUps.map((item) => <li key={item.id} className="rounded border border-line bg-porcelain p-3 text-sm"><p>{item.scheduledOn} · {item.method}</p><p className="mt-1">{item.body}</p><p className="mt-1 text-ink/60">{item.outcome}</p></li>)}
              {followUps.length === 0 ? <li className="text-sm text-ink/60">No follow-ups yet.</li> : null}
            </ol>
            {hasGrant(session, "crm.followups", "write") ? (
              <form action={recordFollowUpAction} className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="leadId" value={lead.id} />
                <label className="grid gap-1 text-sm">Date<input type="date" name="scheduledOn" required className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Method<input name="method" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm sm:col-span-2">Notes<textarea name="body" className="min-h-20 rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Outcome<input name="outcome" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Next date<input type="date" name="nextOn" className="rounded border border-line bg-white px-3 py-2" /></label>
                <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Record follow-up</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {tab === "tasks" ? (
          <div className="grid gap-4">
            <ul className="grid gap-2 text-sm">{taskRows.map((task) => <li key={task.id}>{task.title} · {task.status}{task.dueOn ? ` · due ${task.dueOn}` : ""}</li>)}{taskRows.length === 0 ? <li className="text-ink/60">No tasks.</li> : null}</ul>
            {hasGrant(session, "crm.tasks", "write") ? (
              <form action={createTaskAction} className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="leadId" value={lead.id} />
                <input type="hidden" name="customerId" value={lead.customerId} />
                <input type="hidden" name="return" value={`/crm/leads/${lead.id}?tab=tasks`} />
                <label className="grid gap-1 text-sm sm:col-span-2">Title<input name="title" required className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Due<input type="date" name="dueOn" className="rounded border border-line bg-white px-3 py-2" /></label>
                <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Create task</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {tab === "activity" ? (
          <ol className="grid gap-2 text-sm">{detail.activity.map((event) => <li key={event.id}>{event.eventType} · {event.body}</li>)}</ol>
        ) : null}
        {tab === "references" ? (
          <ul className="grid gap-2 text-sm">
            {documents.map((item) => <li key={item.id}>{item.sourceLabel} · {item.documentType} · {item.externalId}{item.importedValue ? ` · ${item.importedValue}` : ""}</li>)}
            {documents.length === 0 ? <li className="text-ink/60">No external documents. An invoice number is a reference, not the lead identity.</li> : null}
          </ul>
        ) : null}
        {tab === "references" ? <LinkedFiles session={session} leadId={lead.id} returnTo={`/crm/leads/${lead.id}?tab=references`} /> : null}
      </section>
      {hasGrant(session, "crm.leads", "archive") && !lead.archivedAt ? (
        <form action={archiveLeadAction} className="mt-8"><input type="hidden" name="id" value={lead.id} /><button className="text-sm text-red-800 underline" type="submit">Archive lead</button></form>
      ) : null}
    </main>
  );
}
