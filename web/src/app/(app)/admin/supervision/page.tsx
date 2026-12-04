import Link from "next/link";
import { redirect } from "next/navigation";
import { TeamTable } from "@/components/team-table";
import { PERIOD_PRESETS, isUuid, type ActivityFilters } from "@/server/analytics/crm-activity";
import { canSuperviseTeam, ownershipEvents, teamActivity } from "@/server/analytics/team-activity";
import { getSession } from "@/server/auth";
import { listInbox } from "@/server/crm/inbox";
import { listLeads } from "@/server/crm/leads";
import { listTasks } from "@/server/crm/work";

const handlingText: Record<string, string> = { unassigned: "Unassigned", human_handling: "Human handling", ai_copilot: "AI copilot", ai_handling: "AI handling" };

export default async function SupervisionPage({ searchParams }: { searchParams: Promise<ActivityFilters> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSuperviseTeam(session)) redirect("/denied");
  const filters = await searchParams;
  const employeeId = isUuid(filters.employee) ? filters.employee! : "";
  const team = await teamActivity(session, filters);
  if (!team) redirect("/denied");
  const periodQuery = new URLSearchParams(Object.entries({ range: filters.range, from: filters.from, to: filters.to }).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  const selected = team.roster.find((person) => person.id === employeeId);
  const nameOf = (id: string | null) => (id ? team.roster.find((person) => person.id === id)?.name ?? "Unknown employee" : "Nobody");

  // Existing scoped list queries. Each section appears only when the viewer has tenant-wide visibility for it.
  const [conversations, leads, tasks, events] = selected && team.canSee
    ? await Promise.all([
        team.visible.conversations ? listInbox(session, { assigned: selected.id, view: "active", page: 1 }) : null,
        team.visible.leads ? listLeads(session, { assigned: selected.id, status: "open", page: 1 }) : null,
        team.visible.tasks ? listTasks(session, { assigned: selected.id, view: "open", page: 1 }) : null,
        team.visible.conversations ? ownershipEvents(session, selected.id, team.current) : [],
      ])
    : [null, null, null, []];
  const row = team.rows.find((item) => item.employeeId === selected?.id);

  return (
    <main className="dash mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Employees</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Supervision</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">Assigned conversations, leads, and tasks for one employee, with operational event counts for the selected period. Counts are not scores. Viewing a conversation here does not claim it and does not allow a reply.</p>

      <form className="period-tools" action="/admin/supervision">
        <label>Period<select name="range" defaultValue={team.key}>{PERIOD_PRESETS.map((preset) => <option key={preset.key} value={preset.key}>{preset.label}</option>)}</select></label>
        <details open={team.key === "custom" || undefined}><summary>Custom dates</summary><div><label>From<input name="from" type="date" defaultValue={filters.from} /></label><label>Through<input name="to" type="date" defaultValue={filters.to} /></label></div></details>
        <label>Employee<select name="employee" defaultValue={employeeId}><option value="">All employees</option>{team.roster.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
        <button className="primary">Apply</button>
      </form>

      {!team.canSee ? (
        <section className="dash-section">
          <p className="dash-empty">Your role can read the user directory but has no tenant-wide conversation, lead, or task visibility, so employee activity is not shown. No substitute figures are displayed.</p>
          <p className="dash-link"><Link href="/admin/access">Open users and access</Link></p>
        </section>
      ) : team.error ? (
        <p role="alert" className="mt-4 text-sm text-red-800">{team.error}</p>
      ) : (
        <>
          <section className="dash-section" aria-labelledby="sup-counts">
            <header>
              <h2 id="sup-counts">{selected ? selected.name : "All employees"}</h2>
              <p>{team.current.label} in {team.zone}. Event counts use the rules in the employee performance registry. A dash means your role cannot see that kind of record.</p>
            </header>
            {selected && row ? (
              <div className="metric-grid" aria-label={`Counts for ${selected.name}`}>
                <Metric label="Conversations handled" value={row.conversationsHandled} note="Distinct conversations with a human reply" />
                <Metric label="Human replies" value={row.humanReplies} note="AI replies excluded" />
                <Metric label="Human takeovers" value={row.humanTakeovers} />
                <Metric label="Leads won" value={row.leadsWon} />
                <Metric label="Leads lost" value={row.leadsLost} />
                <Metric label="Tasks completed" value={row.tasksCompleted} />
                <Metric label="Open conversations" value={row.openConversations} note="Assigned now" />
                <Metric label="Open leads" value={row.openLeads} note="Assigned now" />
                <Metric label="Open tasks" value={row.openTasks} note={row.overdueTasks ? `${row.overdueTasks} overdue` : "None overdue"} tone={row.overdueTasks ? "alert" : undefined} />
              </div>
            ) : (
              <TeamTable rows={team.rows} aiReplies={team.aiReplies} unattributed={team.unattributedHumanReplies} periodQuery={periodQuery} />
            )}
          </section>

          {selected ? (
            <>
              {conversations ? (
                <section className="dash-section" aria-labelledby="sup-conversations">
                  <header><h2 id="sup-conversations">Assigned conversations</h2><p>Not resolved or archived. {conversations.total} in total{conversations.total > conversations.rows.length ? `, first ${conversations.rows.length} shown` : ""}. Handling mode is separate from status.</p></header>
                  <ul className="sup-list">
                    {conversations.rows.map(({ conversation, customerName, unread }) => (
                      <li key={conversation.id}>
                        <Link href={`/crm/inbox?c=${conversation.id}`}><strong>{conversation.subject || conversation.businessNumber}</strong>
                          <small>{conversation.businessNumber} · {customerName || "Unresolved participant"} · {conversation.status} · {handlingText[conversation.handlingMode] ?? conversation.handlingMode}{unread ? ` · ${unread} unread` : ""}</small></Link>
                      </li>
                    ))}
                  </ul>
                  {conversations.rows.length === 0 ? <p className="dash-empty">No active conversations are assigned to {selected.name}.</p> : null}
                </section>
              ) : null}

              {events.length ? (
                <section className="dash-section" aria-labelledby="sup-events">
                  <header><h2 id="sup-events">Ownership events in the period</h2><p>Claims, transfers, releases, and takeovers recorded in conversation events. The reply counts above come from message actor fields.</p></header>
                  <ul className="sup-list">
                    {events.map((event) => (
                      <li key={event.id}>
                        <Link href={`/crm/inbox?c=${event.conversation_id}`}><strong>{event.reason || event.kind}</strong>
                          <small>{event.business_number} · {event.subject || "No subject"} · from {nameOf(event.from_employee_id)} to {nameOf(event.to_employee_id)} · {new Date(event.created_at).toISOString().slice(0, 16).replace("T", " ")} UTC</small></Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {leads ? (
                <section className="dash-section" aria-labelledby="sup-leads">
                  <header><h2 id="sup-leads">Open leads</h2><p>{leads.total} assigned and open. Estimated values are not shown here because they are not revenue.</p></header>
                  <ul className="sup-list">
                    {leads.rows.map(({ lead, customerName, stageName }) => (
                      <li key={lead.id}><Link href={`/crm/leads/${lead.id}`}><strong>{lead.title}</strong><small>{lead.businessNumber} · {customerName} · {stageName}</small></Link></li>
                    ))}
                  </ul>
                  {leads.rows.length === 0 ? <p className="dash-empty">No open leads are assigned to {selected.name}.</p> : null}
                  <p className="dash-link"><Link href={`/crm/leads?status=open&assigned=${selected.id}`}>Open the filtered lead list</Link></p>
                </section>
              ) : null}

              {tasks ? (
                <section className="dash-section" aria-labelledby="sup-tasks">
                  <header><h2 id="sup-tasks">Open tasks</h2><p>{tasks.total} assigned and open. Due dates use {tasks.today} as today.</p></header>
                  <ul className="sup-list">
                    {tasks.rows.map(({ task, customerName, leadTitle }) => (
                      <li key={task.id}><Link href={`/crm/tasks?view=open&assigned=${selected.id}`}><strong>{task.title}</strong><small>{customerName ?? "No customer"}{leadTitle ? ` · ${leadTitle}` : ""}{task.dueOn ? ` · due ${task.dueOn}` : ""}</small></Link></li>
                    ))}
                  </ul>
                  {tasks.rows.length === 0 ? <p className="dash-empty">No open tasks are assigned to {selected.name}.</p> : null}
                </section>
              ) : null}
            </>
          ) : (
            <p className="dash-link"><Link href={`/crm/inbox?view=unassigned`}>Open the unassigned conversation queue</Link></p>
          )}
        </>
      )}
    </main>
  );
}

function Metric({ label, value, note, tone }: { label: string; value: number | null; note?: string; tone?: "alert" }) {
  return (
    <div className="metric" data-tone={tone}>
      <span className="metric-value">{value === null ? "—" : value}</span>
      <span className="metric-label">{label}</span>
      {note ? <small>{note}</small> : null}
    </div>
  );
}
