import Link from "next/link";
import { redirect } from "next/navigation";
import { archiveAddressAction, saveAddressAction, setCustomerGroupsAction } from "@/app/customer-data-actions";
import { addNoteAction, addReferenceAction, archiveCustomerAction, saveContactAction, saveContactCustomAction, saveCustomAction, updateCustomerAction } from "@/app/crm-actions";
import { CustomerForm } from "@/components/customer-form";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listAddresses } from "@/server/crm/addresses";
import { customerCommerce } from "@/server/crm/customer-commerce";
import { customerChoices, getCustomer } from "@/server/crm/customers";
import { listGroups } from "@/server/crm/groups";
import { documentsForCustomer } from "@/server/crm/documents";
import { leadsForCustomer } from "@/server/crm/leads";
import { conversationsForCustomer } from "@/server/crm/inbox";
import { notesForCustomer, ticketsForCustomer } from "@/server/crm/tickets";
import { followUpsForCustomer, tasksForCustomer } from "@/server/crm/work";
import { LinkedFiles } from "@/components/linked-files";

const TABS = [
  ["overview", "Overview"],
  ["contacts", "Contacts"],
  ["addresses", "Addresses"],
  ["orders", "Orders and invoices"],
  ["leads", "Leads"],
  ["tasks", "Tasks"],
  ["followups", "Follow-ups"],
  ["conversations", "Conversations"],
  ["tickets", "Tickets"],
  ["notes", "Notes"],
  ["activity", "Activity"],
  ["references", "External references"],
] as const;

export default async function CustomerProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const query = await searchParams;
  const [detail, choices, relatedLeads, relatedTasks, relatedFollowUps, documents, relatedConversations, relatedTickets, serviceNotes, addresses, commerce, groups] = await Promise.all([
    getCustomer(session, id),
    customerChoices(session),
    leadsForCustomer(session, id),
    tasksForCustomer(session, id),
    followUpsForCustomer(session, id),
    documentsForCustomer(session, id),
    conversationsForCustomer(session, id),
    ticketsForCustomer(session, id),
    notesForCustomer(session, id),
    listAddresses(session, id),
    customerCommerce(session, id),
    listGroups(session),
  ]);
  if (!detail) redirect("/denied");
  const tab = TABS.some(([key]) => key === query.tab) ? query.tab : "overview";
  const { customer } = detail;
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customer</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{customer.displayName}</h1>
      <p className="mt-2 text-sm text-ink/70">{customer.kind} · {customer.status}{customer.archivedAt ? " · archived" : ""}{detail.groups.length ? ` · ${detail.groups.map((group) => group.name).join(", ")}` : ""}</p>
      {customer.mergedIntoId ? <p className="mt-2 text-sm">This customer was merged into <Link className="text-leaf underline" href={`/crm/customers/${customer.mergedIntoId}`}>another record</Link>.</p> : null}
      {query.error ? <p className="mt-4 text-sm text-red-800">{query.error}</p> : null}
      {query.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      <nav className="mt-6 flex flex-wrap gap-2 text-sm" aria-label="Customer sections">
        {TABS.map(([key, label]) => (
          <Link key={key} href={`/crm/customers/${customer.id}?tab=${key}`} className={`rounded-full border px-3 py-1 ${tab === key ? "border-leaf bg-leaf text-white" : "border-line bg-porcelain"}`}>{label}</Link>
        ))}
      </nav>
      <section className="mt-6">
        {tab === "overview" ? (
          <div className="grid gap-6">
            {hasGrant(session, "crm.customers", "write") ? <CustomerForm action={updateCustomerAction} customer={customer} employees={choices.employees} departments={choices.departments} submitLabel="Save customer" /> : <p className="text-sm">{customer.email} · {customer.phone}</p>}
            {detail.custom.length ? (
              <div className="grid gap-3">
                <h2 className="text-lg text-leaf">Custom fields</h2>
                {detail.custom.map((item) => (
                  <form key={item.field.id} action={saveCustomAction} className="grid gap-2 sm:grid-cols-[12rem_1fr_auto] sm:items-center">
                    <input type="hidden" name="id" value={customer.id} />
                    <input type="hidden" name="fieldId" value={item.field.id} />
                    <input type="hidden" name="expectedVersion" value={item.version} />
                    <label className="text-sm" htmlFor={item.field.id}>{item.field.label}</label>
                    <input id={item.field.id} name="value" defaultValue={item.value} className="rounded border border-line bg-white px-3 py-2 text-sm" />
                    {hasGrant(session, "crm.customers", "write") ? <button className="rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Save</button> : null}
                  </form>
                ))}
              </div>
            ) : null}
            {hasGrant(session, "crm.customers", "write") && groups.length ? (
              <form action={setCustomerGroupsAction} className="grid gap-2">
                <input type="hidden" name="customerId" value={customer.id} />
                <fieldset className="flex flex-wrap gap-3 text-sm">
                  <legend className="mb-1 text-lg text-leaf">Customer groups</legend>
                  {groups.map((group) => (
                    <label key={group.id} className="flex items-center gap-2"><input type="checkbox" name="groupId" value={group.id} defaultChecked={detail.groups.some((item) => item.id === group.id)} /> {group.name}</label>
                  ))}
                </fieldset>
                <button className="w-fit rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Save groups</button>
              </form>
            ) : null}
            {hasGrant(session, "crm.customers", "archive") && !customer.archivedAt ? (
              <form action={archiveCustomerAction}><input type="hidden" name="id" value={customer.id} /><button className="text-sm text-red-800 underline" type="submit">Archive customer</button></form>
            ) : null}
          </div>
        ) : null}
        {tab === "contacts" ? (
          <div className="grid gap-4">
            {detail.contacts.filter((contact) => !contact.archivedAt).map((contact) => (
              <article key={contact.id} className="rounded-lg border border-line bg-porcelain p-4">
                <h2 className="font-medium">{contact.name} {contact.isPrimary ? <span className="text-xs uppercase tracking-wide text-gold">Primary</span> : null}</h2>
                <p className="mt-1 text-sm text-ink/70">{contact.jobTitle}</p>
                <p className="mt-1 text-sm">{contact.email} {contact.phone}</p>
                {(detail.contactCustom.find((item) => item.id === contact.id)?.fields ?? []).map((item) => (
                  <form key={item.field.id} action={saveContactCustomAction} className="mt-3 grid gap-2 sm:grid-cols-[10rem_1fr_auto]">
                    <input type="hidden" name="customerId" value={customer.id} />
                    <input type="hidden" name="contactId" value={contact.id} />
                    <input type="hidden" name="fieldId" value={item.field.id} />
                    <input type="hidden" name="expectedVersion" value={item.version} />
                    <label className="text-sm" htmlFor={`${contact.id}-${item.field.id}`}>{item.field.label}</label>
                    <input id={`${contact.id}-${item.field.id}`} name="value" defaultValue={item.value} className="rounded border border-line bg-white px-3 py-2 text-sm" />
                    {hasGrant(session, "crm.contacts", "write") ? <button className="rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Save</button> : null}
                  </form>
                ))}
              </article>
            ))}
            {detail.contacts.filter((contact) => !contact.archivedAt).length === 0 ? <p className="text-sm text-ink/60">No contacts yet.</p> : null}
            {hasGrant(session, "crm.contacts", "write") ? (
              <form action={saveContactAction} className="grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
                <input type="hidden" name="customerId" value={customer.id} />
                <label className="grid gap-1 text-sm">Name<input name="name" required className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Role<input name="jobTitle" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Email<input name="email" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Phone<input name="phone" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isPrimary" /> Primary contact</label>
                <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Add contact</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {tab === "addresses" ? (
          <div className="grid gap-4">
            {addresses.map((address) => (
              <article key={address.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
                <p className="font-medium">{address.label || "Address"} {address.isDefault ? <span className="text-xs uppercase tracking-wide text-gold">Default</span> : null}</p>
                <p className="mt-1">{[address.line1, address.area, address.city, address.governorate].filter(Boolean).join(", ")}</p>
                {hasGrant(session, "crm.customers", "write") ? (
                  <form action={archiveAddressAction} className="mt-2">
                    <input type="hidden" name="id" value={address.id} />
                    <input type="hidden" name="customerId" value={customer.id} />
                    <button className="text-red-800 underline" type="submit">Remove address</button>
                  </form>
                ) : null}
              </article>
            ))}
            {addresses.length === 0 ? <p className="text-sm text-ink/60">No addresses yet.</p> : null}
            {hasGrant(session, "crm.customers", "write") ? (
              <form action={saveAddressAction} className="grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
                <input type="hidden" name="customerId" value={customer.id} />
                <label className="grid gap-1 text-sm">Label<input name="label" placeholder="Home, office…" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Street address<input name="line1" required className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Area<input name="area" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">City<input name="city" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">Governorate<input name="governorate" className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="isDefault" /> Default delivery address</label>
                <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Add address</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {tab === "orders" ? (
          <div className="grid gap-6 text-sm">
            <section>
              <h2 className="text-lg text-leaf">Order references</h2>
              {commerce?.orders ? (
                <table className="mt-2 w-full text-start">
                  <thead><tr className="border-b border-line text-ink/60"><th className="py-2">Order</th><th>Date</th><th>Status</th><th>Payment</th><th>Delivery</th><th>Value</th></tr></thead>
                  <tbody>
                    {commerce.orders.map((order) => (
                      <tr key={order.id} className="border-b border-line/60">
                        <td className="py-2">{order.sourceSystem} · {order.externalOrderId}</td>
                        <td>{order.orderDate ?? ""}</td>
                        <td>{order.orderStatus}{order.authoritative ? "" : " (unconfirmed)"}</td>
                        <td>{order.paymentStatus}{order.amountPaid ? ` · ${order.amountPaid} paid` : ""}</td>
                        <td>{order.deliveryStatus}</td>
                        <td>{order.authorizedValue ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="mt-2 text-ink/60">Order references are not available for this role.</p>}
              {commerce?.orders?.length === 0 ? <p className="mt-2 text-ink/60">No order references.</p> : null}
            </section>
            <section>
              <h2 className="text-lg text-leaf">Approved invoices</h2>
              {commerce?.invoices ? (
                <ul className="mt-2 grid gap-1">
                  {commerce.invoices.map((invoice) => <li key={invoice.id}>{invoice.invoiceNumber} · {invoice.invoiceDate ?? ""} · {invoice.department} · {invoice.amount ?? ""}</li>)}
                  {commerce.invoices.length === 0 ? <li className="text-ink/60">No approved invoices.</li> : null}
                </ul>
              ) : <p className="mt-2 text-ink/60">Invoices are visible to finance roles only.</p>}
            </section>
          </div>
        ) : null}
        {tab === "leads" ? (
          <ul className="grid gap-2 text-sm">
            {relatedLeads.map(({ lead, stageName }) => <li key={lead.id}><Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/leads/${lead.id}`}>{lead.businessNumber} · {lead.title}</Link> <span className="text-ink/60">{stageName}</span></li>)}
            {relatedLeads.length === 0 ? <li className="text-ink/60">No leads for this customer.</li> : null}
            {hasGrant(session, "crm.leads", "write") ? <li><Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/leads/new?customer=${customer.id}`}>Create a lead</Link></li> : null}
          </ul>
        ) : null}
        {tab === "tasks" ? (
          <ul className="grid gap-2 text-sm">
            {relatedTasks.map((task) => <li key={task.id}>{task.title} · {task.status}{task.dueOn ? ` · ${task.dueOn}` : ""}</li>)}
            {relatedTasks.length === 0 ? <li className="text-ink/60">No tasks for this customer.</li> : null}
          </ul>
        ) : null}
        {tab === "followups" ? (
          <ol className="grid gap-3 text-sm">
            {relatedFollowUps.map((item) => <li key={item.id} className="border-s-2 border-gold ps-3">{item.scheduledOn} · {item.method} · {item.body}</li>)}
            {relatedFollowUps.length === 0 ? <li className="text-ink/60">No follow-ups yet. A new follow-up is added. It does not replace an earlier one.</li> : null}
          </ol>
        ) : null}
        {tab === "notes" ? (
          <div className="grid gap-4">
            {hasGrant(session, "crm.notes", "read") ? detail.notes.map((note) => (
              <article key={note.id} className="rounded-lg border border-line bg-porcelain p-4">
                <p className="text-sm">{note.body}</p>
                <p className="mt-2 text-xs text-ink/50">{note.createdAt.toISOString().slice(0, 16).replace("T", " ")}</p>
              </article>
            )) : <p className="text-sm">Notes are not available for this role.</p>}
            {hasGrant(session, "crm.notes", "write") ? (
              <form action={addNoteAction} className="grid gap-2">
                <input type="hidden" name="id" value={customer.id} />
                <label className="grid gap-1 text-sm">Internal note<textarea name="body" required className="min-h-24 rounded border border-line bg-white px-3 py-2" /></label>
                <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Save note</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {tab === "activity" ? (
          <ol className="grid gap-3">
            {hasGrant(session, "crm.activity", "read") ? detail.activity.map((event) => (
              <li key={event.id} className="border-s-2 border-gold ps-3">
                <p className="text-sm">{event.eventType}</p>
                <p className="text-xs text-ink/50">{event.createdAt.toISOString().slice(0, 16).replace("T", " ")} {event.body}</p>
              </li>
            )) : <li className="text-sm">Activity is not available for this role.</li>}
          </ol>
        ) : null}
        {tab === "references" ? (
          <div className="grid gap-4">
            <ul className="grid gap-2 text-sm">
              {detail.refs.map((ref) => <li key={ref.id} className="rounded border border-line bg-porcelain px-3 py-2">{ref.sourceLabel} · {ref.entityType} · {ref.externalId}</li>)}
              {documents.map((ref) => <li key={ref.id} className="rounded border border-line bg-porcelain px-3 py-2">{ref.sourceLabel} · {ref.documentType} · {ref.externalId}{ref.importedValue ? ` · ${ref.importedValue}` : ""}</li>)}
              {detail.refs.length === 0 ? <li className="text-ink/60">No external references.</li> : null}
            </ul>
            {hasGrant(session, "crm.customers", "write") ? (
              <form action={addReferenceAction} className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="id" value={customer.id} />
                <label className="grid gap-1 text-sm">Source name<input name="sourceLabel" required className="rounded border border-line bg-white px-3 py-2" /></label>
                <label className="grid gap-1 text-sm">External identifier<input name="externalId" required className="rounded border border-line bg-white px-3 py-2" /></label>
                <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Add reference</button>
              </form>
            ) : null}
            <LinkedFiles session={session} customerId={customer.id} returnTo={`/crm/customers/${customer.id}?tab=references`} />
          </div>
        ) : null}
        {tab === "conversations" ? (
          <ul className="grid gap-2 text-sm">
            {relatedConversations.map((conversation) => <li key={conversation.id}><Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/inbox/${conversation.id}`}>{conversation.businessNumber} · {conversation.subject} · {conversation.status}</Link></li>)}
            {relatedConversations.length === 0 ? <li className="text-ink/60">No conversations are linked to this customer.</li> : null}
          </ul>
        ) : null}
        {tab === "tickets" ? (
          <ul className="grid gap-2 text-sm">
            {relatedTickets.map((ticket) => <li key={ticket.id}><Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/tickets/${ticket.id}`}>{ticket.ticketNumber} · {ticket.subject} · {ticket.status}</Link></li>)}
            {relatedTickets.length === 0 ? <li className="text-ink/60">No tickets are linked to this customer.</li> : null}
          </ul>
        ) : null}
      </section>
      {serviceNotes.length ? <p className="mt-6 text-sm text-ink/60">{serviceNotes.length} internal service notes are stored for this customer.</p> : null}
    </main>
  );
}
