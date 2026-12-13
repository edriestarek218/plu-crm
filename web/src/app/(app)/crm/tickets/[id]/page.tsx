import Link from "next/link";
import { redirect } from "next/navigation";
import { addServiceNoteAction, createTicketTaskAction, updateTicketAction } from "@/app/comm-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { getConversation } from "@/server/crm/inbox";
import { getTicket, ticketCatalog } from "@/server/crm/tickets";

export default async function TicketDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const query = await searchParams;
  const [detail, catalog] = await Promise.all([getTicket(session, id), ticketCatalog(session)]);
  if (!detail || !catalog) redirect("/denied");
  const { ticket } = detail;
  const capturedRequirements = Object.entries(ticket.requirementsJson ?? {});
  const missingRequirements = ticket.missingFieldsJson ?? [];
  const linked = [];
  for (const link of detail.links) {
    const conversation = await getConversation(session, link.conversationId);
    if (conversation) linked.push(conversation);
  }
  return (
    <main className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <section>
        <p className="text-xs uppercase tracking-[0.16em] text-ink/50">{ticket.ticketNumber}</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{ticket.subject}</h1>
        <p className="mt-2 text-sm text-ink/70">{ticket.status} · {ticket.priority}{ticket.dueOn ? ` · due ${ticket.dueOn}` : ""}</p>
        {query.error ? <p className="mt-4 text-sm text-red-800">{query.error}</p> : null}
        {query.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
        <p className="mt-4 whitespace-pre-wrap text-sm">{ticket.description}</p>
        {ticket.source === "whatsapp" ? (
          <section className="mt-6 rounded-lg border border-line bg-porcelain p-4">
            <h2 className="text-lg text-leaf">WhatsApp request details</h2>
            <p className="mt-1 text-sm text-ink/60">Captured from customer messages. Confirm details before fulfillment.</p>
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              {capturedRequirements.map(([key, value]) => (
                <div key={key}><dt className="font-medium capitalize text-ink/60">{key.replaceAll("_", " ")}</dt><dd>{value}</dd></div>
              ))}
            </dl>
            {missingRequirements.length ? <p className="mt-3 text-sm text-amber-900">Still needed: {missingRequirements.map((key) => key.replaceAll("_", " ")).join(", ")}</p> : null}
          </section>
        ) : null}
        {ticket.resolutionSummary ? <p className="mt-4 text-sm">Resolution: {ticket.resolutionSummary}</p> : null}
        {ticket.reopenReason ? <p className="mt-2 text-sm">Reopen reason: {ticket.reopenReason}</p> : null}
        {detail.custom.length ? (
          <div className="mt-6 grid gap-2">
            <h2 className="text-lg text-leaf">Custom fields</h2>
            {detail.custom.map((item) => <p key={item.field.id} className="text-sm">{item.field.label}: {item.value}</p>)}
          </div>
        ) : null}
        <h2 className="mt-8 text-lg text-leaf">Internal notes</h2>
        <ul className="mt-3 grid gap-2 text-sm">{detail.notes.map((note) => <li key={note.id} className="rounded border border-gold bg-[#F4F1E9] px-3 py-2">{note.body}</li>)}{detail.notes.length === 0 ? <li className="text-ink/60">No internal notes.</li> : null}</ul>
        {hasGrant(session, "crm.notes", "write") ? (
          <form action={addServiceNoteAction} className="mt-3 grid gap-2">
            <input type="hidden" name="ticketId" value={ticket.id} />
            <input type="hidden" name="customerId" value={ticket.customerId ?? ""} />
            <textarea name="body" className="min-h-16 rounded border border-line bg-white px-3 py-2 text-sm" />
            <button className="w-fit rounded border border-line px-3 py-2 text-sm" type="submit">Save internal note</button>
          </form>
        ) : null}
        <h2 className="mt-8 text-lg text-leaf">History</h2>
        <ol className="mt-3 grid gap-2 text-sm">{detail.events.map((event) => <li key={event.id}>{event.createdAt.toISOString().slice(0, 16).replace("T", " ")} · {event.kind} · {event.fromValue} {event.toValue} · {event.reason}</li>)}</ol>
      </section>
      <aside className="rounded-lg border border-line bg-porcelain p-4">
        <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Customer</h2>
        {ticket.customerId ? <Link className="mt-2 block text-sm text-leaf underline" href={`/crm/customers/${ticket.customerId}`}>{detail.customerName}</Link> : <p className="mt-2 text-sm">Unresolved customer</p>}
        {hasGrant(session, "crm.tickets", "write") ? (
          <form action={updateTicketAction} className="mt-4 grid gap-2 text-sm">
            <input type="hidden" name="id" value={ticket.id} />
            <input type="hidden" name="version" value={ticket.assignmentVersion} />
            <label className="grid gap-1">Status
              <select name="status" defaultValue={ticket.status} className="rounded border border-line bg-white px-3 py-2">{catalog.statuses.filter((status) => status.enabled).map((status) => <option key={status.key} value={status.key}>{status.name}</option>)}</select>
            </label>
            <label className="grid gap-1">Priority
              <select name="priority" defaultValue={ticket.priority} className="rounded border border-line bg-white px-3 py-2">{catalog.priorities.filter((priority) => priority.enabled).map((priority) => <option key={priority.key} value={priority.key}>{priority.name}</option>)}</select>
            </label>
            <label className="grid gap-1">Assigned
              <select name="assignedEmployeeId" defaultValue={ticket.assignedEmployeeId ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Unassigned</option>{catalog.employees.map((person) => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select>
            </label>
            <label className="grid gap-1">Due<input type="date" name="dueOn" defaultValue={ticket.dueOn ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
            <label className="grid gap-1">Resolution summary<textarea name="summary" className="min-h-16 rounded border border-line bg-white px-3 py-2" /></label>
            <label className="grid gap-1">Reopen reason<textarea name="reason" className="min-h-16 rounded border border-line bg-white px-3 py-2" /></label>
            <button className="w-fit rounded bg-leaf px-3 py-2 text-white" type="submit">Save ticket</button>
          </form>
        ) : null}
        <h2 className="mt-6 text-sm font-medium">Conversations</h2>
        <ul className="mt-2 grid gap-1 text-sm">{linked.map((item) => <li key={item.conversation.id}><Link className="underline" href={`/crm/inbox/${item.conversation.id}`}>{item.conversation.businessNumber}</Link></li>)}</ul>
        {hasGrant(session, "crm.tasks", "write") ? (
          <form action={createTicketTaskAction} className="mt-6 grid gap-2 text-sm">
            <input type="hidden" name="ticketId" value={ticket.id} />
            <label className="grid gap-1">Related task<input name="title" className="rounded border border-line bg-white px-3 py-2" /></label>
            <button className="w-fit rounded border border-line px-3 py-2" type="submit">Create task</button>
          </form>
        ) : null}
      </aside>
    </main>
  );
}
