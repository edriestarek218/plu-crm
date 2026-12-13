import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listContacts } from "@/server/crm/customers";

export default async function ContactsPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const listed = await listContacts(session, { q: params.q, page: Number(params.page ?? "1") });
  if (!listed) redirect("/denied");
  const canExport = hasGrant(session, "crm.customers", "export");
  return (
    <main className="mx-auto max-w-5xl">
      <PageHeader
        title="Contacts"
        description="Find contacts and open their customer profiles."
        actions={canExport ? (
          <details className="relative">
            <summary className="cursor-pointer rounded-lg border border-line bg-white px-3 py-2 text-sm font-medium text-leaf">Export contacts</summary>
            <div className="absolute inset-x-0 z-10 mt-1 grid gap-2 rounded-lg border border-line bg-white p-3 text-sm text-leaf shadow-sm">
              <a className="underline underline-offset-4" href="/crm/contacts/export" download>Export CSV</a>
              <a className="underline underline-offset-4" href="/crm/contacts/export?format=xlsx" download>Export XLSX</a>
            </div>
          </details>
        ) : null}
      />
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <form className="mt-6 flex flex-wrap gap-3" action="/crm/contacts">
        <label className="grid gap-1 text-sm">Search<input name="q" defaultValue={params.q ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
        <button className="self-end rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Apply</button>
      </form>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-start text-ink/55"><th className="px-2 py-2">Name</th><th className="px-2 py-2">Role</th><th className="px-2 py-2">Customer</th><th className="px-2 py-2">Primary</th></tr></thead>
          <tbody>
            {listed.rows.map(({ contact, customer }) => (
              <tr key={contact.id} className="border-t border-line">
                <td className="px-2 py-2">{contact.name}</td>
                <td className="px-2 py-2">{contact.jobTitle}</td>
                <td className="px-2 py-2"><Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/customers/${customer.id}`}>{customer.displayName}</Link></td>
                <td className="px-2 py-2">{contact.isPrimary ? "Yes" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {listed.rows.length === 0 ? <p className="mt-4 text-sm text-ink/60">{params.q?.trim() ? "No contacts match your search." : "No contacts yet."}</p> : null}
      </div>
      <p className="mt-4 text-sm text-ink/60">Page {listed.page} of {listed.pageCount}. {listed.total} contacts.</p>
    </main>
  );
}
