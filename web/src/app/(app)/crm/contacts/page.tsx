import Link from "next/link";
import { redirect } from "next/navigation";
import { archiveContactAction } from "@/app/crm-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listContacts } from "@/server/crm/customers";

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const listed = await listContacts(session, { q: params.q, page: Number(params.page ?? "1") });
  if (!listed) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Contacts</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Contacts</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">A contact belongs to one customer. Another phone number or email is another contact, not another customer.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <form className="mt-6 flex flex-wrap gap-3" action="/crm/contacts">
        <label className="grid gap-1 text-sm">Search<input name="q" defaultValue={params.q ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
        <button className="self-end rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Apply</button>
      </form>
      <p className="mt-3 flex flex-wrap gap-4 text-sm"><a className="text-leaf underline decoration-gold underline-offset-4" href="/exchange/template?dataset=contact">Empty contact template</a>{hasGrant(session, "crm.customers", "export") ? <a className="text-leaf underline decoration-gold underline-offset-4" href="/crm/contacts/export">Export CSV</a> : null}{hasGrant(session, "crm.customers", "export") ? <a className="text-leaf underline decoration-gold underline-offset-4" href="/crm/contacts/export?format=xlsx">Export XLSX</a> : null}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-start text-ink/55"><th className="px-2 py-2">Name</th><th className="px-2 py-2">Role</th><th className="px-2 py-2">Customer</th><th className="px-2 py-2">Primary</th><th className="px-2 py-2"></th></tr></thead>
          <tbody>
            {listed.rows.map(({ contact, customer }) => (
              <tr key={contact.id} className="border-t border-line">
                <td className="px-2 py-2">{contact.name}</td>
                <td className="px-2 py-2">{contact.jobTitle}</td>
                <td className="px-2 py-2"><Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/customers/${customer.id}`}>{customer.displayName}</Link></td>
                <td className="px-2 py-2">{contact.isPrimary ? "Yes" : ""}</td>
                <td className="px-2 py-2">
                  {hasGrant(session, "crm.contacts", "write") ? (
                    <form action={archiveContactAction}><input type="hidden" name="contactId" value={contact.id} /><button className="text-sm underline" type="submit">Archive</button></form>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {listed.rows.length === 0 ? <p className="mt-4 text-sm text-ink/60">No contacts yet.</p> : null}
      </div>
      <p className="mt-4 text-sm text-ink/60">Page {listed.page} of {listed.pageCount}. {listed.total} contacts.</p>
    </main>
  );
}
