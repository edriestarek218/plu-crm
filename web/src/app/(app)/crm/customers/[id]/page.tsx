import Link from "next/link";
import { redirect } from "next/navigation";
import { addNoteAction, addReferenceAction, archiveCustomerAction, saveContactAction, saveCustomAction, updateCustomerAction } from "@/app/crm-actions";
import { CustomerForm } from "@/components/customer-form";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { customerChoices, getCustomer } from "@/server/crm/customers";

const TABS = [
  ["overview", "Overview"],
  ["contacts", "Contacts"],
  ["notes", "Notes"],
  ["activity", "Activity"],
  ["references", "External references"],
] as const;

export default async function CustomerProfilePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const query = await searchParams;
  const [detail, choices] = await Promise.all([getCustomer(session, id), customerChoices(session)]);
  if (!detail) redirect("/denied");
  const tab = TABS.some(([key]) => key === query.tab) ? query.tab : "overview";
  const { customer } = detail;
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customer</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{customer.displayName}</h1>
      <p className="mt-2 text-sm text-ink/70">{customer.kind} · {customer.status}{customer.archivedAt ? " · archived" : ""}</p>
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
                    <label className="text-sm" htmlFor={item.field.id}>{item.field.label}</label>
                    <input id={item.field.id} name="value" defaultValue={item.value} className="rounded border border-line bg-white px-3 py-2 text-sm" />
                    {hasGrant(session, "crm.customers", "write") ? <button className="rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Save</button> : null}
                  </form>
                ))}
              </div>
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
          </div>
        ) : null}
      </section>
      <section className="mt-10">
        <h2 className="text-sm font-medium uppercase tracking-[0.12em] text-ink/55">Not available yet</h2>
        <ul className="mt-3 grid gap-1 text-sm text-ink/60 sm:grid-cols-2">
          {["Leads", "External orders", "Invoices for this customer", "Tickets", "Conversations", "Tasks and follow-ups"].map((item) => <li key={item}>{item}</li>)}
        </ul>
      </section>
    </main>
  );
}
