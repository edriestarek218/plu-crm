import Link from "next/link";
import { redirect } from "next/navigation";
import { addServiceNoteAction, assignConversationAction, linkConversationCustomerAction, recordMessageAction, sendWhatsAppReplyAction, setConversationStatusAction } from "@/app/comm-actions";
import { RecordSearch } from "@/components/record-search";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { connectionLabel, getConversation, listInbox } from "@/server/crm/inbox";
import { whatsappConfigured } from "@/server/crm/whatsapp";
import { leadChoices } from "@/server/crm/leads";
import { ticketsForCustomer } from "@/server/crm/tickets";
import { tasksForCustomer } from "@/server/crm/work";

function messageLabel(message: { direction: string; recordingState: string; externalDelivery: string }) {
  if (message.externalDelivery) return message.direction === "in" ? "WhatsApp incoming" : `WhatsApp outgoing · ${message.externalDelivery}`;
  const kind = message.direction === "in" ? "Recorded incoming" : message.recordingState === "draft" ? "Local draft" : "Recorded outgoing";
  return `${kind} · ${message.recordingState} · not delivered`;
}

export default async function ConversationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string; sent?: string; before?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const query = await searchParams;
  const [detail, directory, choices] = await Promise.all([
    getConversation(session, id, query.before),
    listInbox(session, { page: 1 }),
    leadChoices(session),
  ]);
  if (!detail || !directory) redirect("/denied");
  const { conversation } = detail;
  const relatedTickets = conversation.customerId ? await ticketsForCustomer(session, conversation.customerId) : [];
  const relatedTasks = conversation.customerId ? await tasksForCustomer(session, conversation.customerId) : [];
  const oldest = detail.messages[0]?.createdAt.toISOString();
  const canReplyOnWhatsApp = detail.channelKey === "whatsapp" && whatsappConfigured() && hasGrant(session, "crm.messages", "write");
  return (
    <main className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[16rem_minmax(0,1fr)_18rem]">
      <aside className="hidden rounded-lg border border-line bg-porcelain p-3 lg:block">
        <Link className="text-sm text-leaf underline decoration-gold underline-offset-4" href="/crm/inbox">All conversations</Link>
        <ul className="mt-3 grid gap-2 text-sm">
          {directory.rows.map((row) => (
            <li key={row.conversation.id}><Link className={row.conversation.id === id ? "font-medium text-leaf" : ""} href={`/crm/inbox/${row.conversation.id}`}>{row.conversation.subject || row.conversation.businessNumber}</Link></li>
          ))}
        </ul>
      </aside>
      <section>
        <Link className="text-sm text-leaf underline decoration-gold underline-offset-4 lg:hidden" href="/crm/inbox">Back to inbox</Link>
        <p className="mt-2 text-xs uppercase tracking-[0.16em] text-ink/50">{conversation.businessNumber}</p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{conversation.subject}</h1>
        <p className="mt-2 text-sm text-ink/70">{detail.channelName} · {connectionLabel(detail.connectionState)} · {conversation.status} · {conversation.priority}</p>
        <p className="mt-1 text-sm">{detail.customerName || "Unresolved participant"}</p>
        {query.error ? <p className="mt-4 text-sm text-red-800">{query.error}</p> : null}
        {query.saved ? <p className="mt-4 text-sm text-leaf">Saved. Nothing was delivered to an external provider.</p> : null}
        {query.sent ? <p className="mt-4 text-sm text-leaf">Sent to WhatsApp. The delivery status updates as WhatsApp reports it.</p> : null}
        {oldest ? <Link className="mt-4 inline-block text-sm underline" href={`/crm/inbox/${id}?before=${encodeURIComponent(oldest)}`}>Load older messages</Link> : null}
        <ol className="mt-4 grid gap-3">
          {detail.messages.map((message) => (
            <li key={message.id} className={`rounded-lg border px-4 py-3 text-sm ${message.direction === "internal" ? "border-gold bg-[#F4F1E9]" : message.direction === "out" ? "border-line bg-porcelain ms-8" : "border-line bg-white me-8"}`}>
              <p className="text-xs uppercase tracking-wide text-ink/50">{messageLabel(message)}</p>
              <p className="mt-2 whitespace-pre-wrap">{message.body}</p>
              <p className="mt-2 text-xs text-ink/45">{message.createdAt.toISOString()}</p>
            </li>
          ))}
          {detail.messages.length === 0 ? <li className="text-sm text-ink/60">No messages are recorded.</li> : null}
        </ol>
        {canReplyOnWhatsApp ? (
          <form action={sendWhatsAppReplyAction} className="mt-6 grid gap-3 rounded-lg border border-leaf bg-white p-4">
            <input type="hidden" name="conversationId" value={conversation.id} />
            <input type="hidden" name="idempotencyKey" value={crypto.randomUUID()} />
            <label className="grid gap-1 text-sm">Reply on WhatsApp
              <textarea name="body" required maxLength={4096} className="min-h-24 rounded border border-line bg-white px-3 py-2" />
            </label>
            <p className="text-xs text-ink/60">WhatsApp accepts free-text replies only within 24 hours of the customer&apos;s last message.</p>
            <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Send on WhatsApp</button>
          </form>
        ) : null}
        {hasGrant(session, "crm.messages", "write") ? (
          <form action={recordMessageAction} className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4">
            <input type="hidden" name="conversationId" value={conversation.id} />
            <label className="grid gap-1 text-sm">What happened
              <textarea name="body" required className="min-h-24 rounded border border-line bg-white px-3 py-2" />
            </label>
            <label className="grid gap-1 text-sm">Direction
              <select name="direction" className="rounded border border-line bg-white px-3 py-2"><option value="in">Incoming, already received</option><option value="out">Outgoing, already sent outside PLU</option></select>
            </label>
            <div className="flex flex-wrap gap-2">
              <button className="rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Record communication</button>
              <button className="rounded border border-line px-4 py-2 text-sm" name="draft" value="yes" type="submit">Save draft</button>
            </div>
          </form>
        ) : null}
        {hasGrant(session, "crm.notes", "write") ? (
          <form action={addServiceNoteAction} className="mt-4 grid gap-2">
            <input type="hidden" name="conversationId" value={conversation.id} />
            <input type="hidden" name="customerId" value={conversation.customerId ?? ""} />
            <label className="grid gap-1 text-sm">Internal note<textarea name="body" className="min-h-16 rounded border border-line bg-white px-3 py-2" /></label>
            <button className="w-fit rounded border border-line px-4 py-2 text-sm" type="submit">Save internal note</button>
          </form>
        ) : null}
      </section>
      <aside className="rounded-lg border border-line bg-porcelain p-4">
        <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Context</h2>
        {conversation.customerId ? <Link className="mt-3 block text-sm text-leaf underline decoration-gold underline-offset-4" href={`/crm/customers/${conversation.customerId}`}>Open customer profile</Link> : <p className="mt-3 text-sm">No customer is linked.</p>}
        {hasGrant(session, "crm.conversations", "write") ? (
          <form action={linkConversationCustomerAction} className="mt-4 grid gap-2">
            <input type="hidden" name="id" value={conversation.id} />
            <RecordSearch kind="customer" name="customerId" label="Link a customer" />
            <button className="w-fit rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Link customer</button>
          </form>
        ) : null}
        {hasGrant(session, "crm.conversations", "write") ? (
          <form action={assignConversationAction} className="mt-4 grid gap-2 text-sm">
            <input type="hidden" name="id" value={conversation.id} />
            <input type="hidden" name="version" value={conversation.assignmentVersion} />
            <label className="grid gap-1">Assignment
              <select name="employeeId" defaultValue={conversation.assignedEmployeeId ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">Unassigned</option>{choices.employees.map((person) => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select>
            </label>
            <button className="w-fit rounded border border-line px-3 py-2" type="submit">Save assignment</button>
          </form>
        ) : null}
        {hasGrant(session, "crm.conversations", "write") ? (
          <form action={setConversationStatusAction} className="mt-4 grid gap-2 text-sm">
            <input type="hidden" name="id" value={conversation.id} />
            <input type="hidden" name="version" value={conversation.assignmentVersion} />
            <label className="grid gap-1">Status
              <select name="status" defaultValue={conversation.status} className="rounded border border-line bg-white px-3 py-2">{detail.statuses.map((status) => <option key={status.key} value={status.key}>{status.name}</option>)}</select>
            </label>
            <button className="w-fit rounded border border-line px-3 py-2" type="submit">Update status</button>
          </form>
        ) : null}
        <h3 className="mt-6 text-sm font-medium">Tickets</h3>
        <ul className="mt-2 grid gap-1 text-sm">{relatedTickets.map((ticket) => <li key={ticket.id}><Link className="underline" href={`/crm/tickets/${ticket.id}`}>{ticket.ticketNumber}</Link></li>)}</ul>
        {hasGrant(session, "crm.tickets", "write") ? <Link className="mt-2 inline-block text-sm text-leaf underline" href={`/crm/tickets/new?conversation=${conversation.id}&customer=${conversation.customerId ?? ""}`}>Create a ticket</Link> : null}
        {hasGrant(session, "crm.leads", "write") ? <Link className="mt-2 block text-sm text-leaf underline" href={`/crm/leads/new?customer=${conversation.customerId ?? ""}`}>Create a lead</Link> : null}
        <h3 className="mt-6 text-sm font-medium">Tasks</h3>
        <ul className="mt-2 grid gap-1 text-sm">{relatedTasks.map((task) => <li key={task.id}>{task.title}</li>)}</ul>
        <h3 className="mt-6 text-sm font-medium">History</h3>
        <ol className="mt-2 grid gap-2 text-xs text-ink/70">{detail.events.map((event) => <li key={event.id}>{event.kind}: {event.fromValue} {event.toValue} {event.reason}</li>)}</ol>
      </aside>
    </main>
  );
}
