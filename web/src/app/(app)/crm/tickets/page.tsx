import Link from "next/link";
import { redirect } from "next/navigation";
import { updateTicketAction } from "@/app/comm-actions";
import { saveViewAction } from "@/app/crm-actions";
import { TicketBoard } from "@/components/ticket-board";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listTickets, ticketBoard, ticketCatalog } from "@/server/crm/tickets";
import { loadSavedView } from "@/server/crm/views";

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ view?: string; q?: string; status?: string; priority?: string; page?: string; board?: string; take?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const saved = await loadSavedView(session, "ticket");
  const filters = { ...saved?.filters, ...params };
  const catalog = await ticketCatalog(session);
  if (!catalog) redirect("/denied");
  const take: Record<string, number> = {};
  for (const part of (params.take ?? "").split(",")) {
    const [key, count] = part.split(":");
    if (key && Number(count) > 0) take[key] = Number(count);
  }
  const board = params.board === "1" ? await ticketBoard(session, take) : null;
  const listed = params.board === "1" ? null : await listTickets(session, { view: filters.view, q: filters.q, status: filters.status, priority: filters.priority, page: Number(params.page ?? "1") });
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customer service</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Tickets</h1>
        <p className="text-sm text-ink/60">{listed ? `${listed.total} matching tickets` : "Board"}</p>
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">A ticket is a customer request. It is not a lead and it is not a conversation. Category and status names are configurable CRM defaults, not a verified client policy.</p>
      <form className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2 lg:grid-cols-4" action="/crm/tickets">
        <label className="grid gap-1 text-sm">Search<input name="q" defaultValue={filters.q ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">View
          <select name="view" defaultValue={filters.view ?? "all"} className="rounded border border-line bg-white px-3 py-2"><option value="all">All</option><option value="open">Open</option><option value="mine">Mine</option><option value="unassigned">Unassigned</option><option value="overdue">Overdue</option><option value="resolved">Resolved</option></select>
        </label>
        <label className="grid gap-1 text-sm">Status
          <select name="status" defaultValue={filters.status ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Any</option>{catalog.statuses.map((status) => <option key={status.key} value={status.key}>{status.name}</option>)}</select>
        </label>
        <label className="grid gap-1 text-sm">Priority
          <select name="priority" defaultValue={filters.priority ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Any</option>{catalog.priorities.map((priority) => <option key={priority.key} value={priority.key}>{priority.name}</option>)}</select>
        </label>
        {params.board === "1" ? <input type="hidden" name="board" value="1" /> : null}
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Apply</button>
      </form>
      <form action={saveViewAction} className="mt-3">
        <input type="hidden" name="datasetKey" value="ticket" />
        <input type="hidden" name="q" value={filters.q ?? ""} />
        <input type="hidden" name="view" value={filters.view ?? ""} />
        <input type="hidden" name="status" value={filters.status ?? ""} />
        <input type="hidden" name="priority" value={filters.priority ?? ""} />
        <button className="text-sm text-leaf underline decoration-gold underline-offset-4" type="submit">Save this view</button>
      </form>
      {params.saved ? <p className="mt-3 text-sm text-leaf">View saved.</p> : null}
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        <Link className="text-leaf underline decoration-gold underline-offset-4" href={params.board === "1" ? "/crm/tickets" : "/crm/tickets?board=1"}>{params.board === "1" ? "Table" : "Board"}</Link>
        {hasGrant(session, "crm.tickets", "write") ? <Link className="text-leaf underline decoration-gold underline-offset-4" href="/crm/tickets/new">Create ticket</Link> : null}
        <Link className="text-leaf underline decoration-gold underline-offset-4" href="/exchange/template?dataset=ticket">Empty template</Link>
        {hasGrant(session, "crm.tickets", "export") ? <a className="text-leaf underline decoration-gold underline-offset-4" href="/crm/tickets/export" download>Export CSV</a> : null}
      </div>
      {listed ? <p className="mt-4 text-sm text-ink/60">{catalog.statuses.map((status) => `${status.name} ${listed.counts.find((row) => row.status === status.key)?.n ?? 0}`).join(" · ")}</p> : null}
      {board ? (
        <>
          <p className="mt-4 text-sm text-ink/60">{board.statuses.map((status) => `${status.name} ${board.counts.find((row) => row.status === status.key)?.n ?? 0}`).join(" · ")}</p>
          <TicketBoard action={updateTicketAction} statuses={board.statuses.map((status) => ({ key: status.key, name: status.name, kind: status.kind }))} cards={board.rows.map(({ ticket, customerName }) => ({ id: ticket.id, status: ticket.status, subject: ticket.subject, ticketNumber: ticket.ticketNumber, customerName: customerName ?? "", priority: ticket.priority, version: ticket.assignmentVersion }))} />
          <p className="mt-3 flex flex-wrap gap-3 text-sm">{board.statuses.map((status) => {
            const total = Number(board.counts.find((row) => row.status === status.key)?.n ?? 0);
            const shown = board.rows.filter((row) => row.ticket.status === status.key).length;
            if (shown >= total) return null;
            const next = { ...take, [status.key]: shown + 25 };
            return <Link key={status.key} className="underline" href={`/crm/tickets?board=1&take=${Object.entries(next).map(([key, count]) => `${key}:${count}`).join(",")}`}>Load more {status.name}</Link>;
          })}</p>
        </>
      ) : null}
      {listed ? (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-start text-ink/55"><th className="px-2 py-2">Ticket</th><th className="px-2 py-2">Subject</th><th className="px-2 py-2">Customer</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Priority</th><th className="px-2 py-2">Due</th></tr></thead>
            <tbody>
              {listed.rows.map(({ ticket, customerName }) => (
                <tr key={ticket.id} className="border-t border-line">
                  <td className="px-2 py-2">{ticket.ticketNumber}</td>
                  <td className="px-2 py-2"><Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/tickets/${ticket.id}`}>{ticket.subject}</Link></td>
                  <td className="px-2 py-2">{customerName || "Unresolved"}</td>
                  <td className="px-2 py-2">{ticket.status}</td>
                  <td className="px-2 py-2">{ticket.priority}</td>
                  <td className="px-2 py-2">{ticket.dueOn ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {listed.rows.length === 0 ? <p className="mt-4 text-sm text-ink/60">No tickets match this view.</p> : null}
          <p className="mt-4 text-sm text-ink/60">Page {listed.page} of {listed.pageCount}</p>
        </div>
      ) : null}
    </main>
  );
}
