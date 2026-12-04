import { FormDrawer } from "@/components/form-drawer";
import { CustomerForm } from "@/components/customer-form";
import { createCustomerAction } from "@/app/crm-actions";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { canReadCustomers, customerChoices, listCustomers, seesAllCustomers } from "@/server/crm/customers";
import { hasGrant } from "@/server/access";

export default async function CustomersPage({ searchParams }: { searchParams: Promise<{ q?: string; kind?: string; status?: string; assigned?: string; department?: string; archived?: string; page?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canReadCustomers(session)) redirect("/denied");
  const params = await searchParams;
  const page = Number(params.page ?? "1");
  const [listed, choices] = await Promise.all([
    listCustomers(session, { ...params, page }),
    customerChoices(session),
  ]);
  if (!listed) redirect("/denied");
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value && key !== "page") query.set(key, value);
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Customers</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Customers</h1>
        <p className="text-sm text-ink/60">{listed.total} {listed.total === 1 ? "customer" : "customers"}</p>
      </div>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <form className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2 lg:grid-cols-3" action="/crm/customers">
        <label className="grid gap-1 text-sm">Search<input name="q" defaultValue={params.q ?? ""} className="rounded border border-line bg-white px-3 py-2" /></label>
        <label className="grid gap-1 text-sm">Kind
          <select name="kind" defaultValue={params.kind ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">All</option><option value="individual">Individual</option><option value="business">Business</option></select>
        </label>
        <label className="grid gap-1 text-sm">Status
          <select name="status" defaultValue={params.status ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">All</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        </label>
        {seesAllCustomers(session) ? (
          <label className="grid gap-1 text-sm">Assigned employee
            <select name="assigned" defaultValue={params.assigned ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">All</option>{choices.employees.map((person) => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select>
          </label>
        ) : null}
        <label className="grid gap-1 text-sm">Department
          <select name="department" defaultValue={params.department ?? ""} className="rounded border border-line bg-white px-3 py-2"><option value="">All</option>{choices.departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}</select>
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="archived" value="yes" defaultChecked={params.archived === "yes"} /> Archived</label>
        <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Apply</button>
      </form>
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        {hasGrant(session, "crm.customers", "write") ? <FormDrawer label="Create customer"><CustomerForm action={createCustomerAction} employees={choices.employees} departments={choices.departments} submitLabel="Create customer" /></FormDrawer> : null}
        {hasGrant(session, "crm.customers", "export") ? <a className="text-leaf underline decoration-gold underline-offset-4" href="/crm/customers/export">Export CSV</a> : null}
        {hasGrant(session, "crm.customers", "export") ? <a className="text-leaf underline decoration-gold underline-offset-4" href="/crm/customers/export?format=xlsx">Export XLSX</a> : null}
        {hasGrant(session, "import", "commit") && hasGrant(session, "crm.customers", "write") ? <Link className="text-leaf underline decoration-gold underline-offset-4" href="/exchange/import">Import</Link> : null}
        <a className="text-leaf underline decoration-gold underline-offset-4" href="/exchange/template?dataset=customer">Empty template</a>
      </div>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-start text-ink/55"><th className="px-2 py-2">Name</th><th className="px-2 py-2">Kind</th><th className="px-2 py-2">Status</th><th className="px-2 py-2">Email</th><th className="px-2 py-2">Phone</th>{listed.columns.map((column) => <th key={column.id} className="px-2 py-2">{column.label}</th>)}</tr></thead>
          <tbody>
            {listed.rows.map((customer) => (
              <tr key={customer.id} className="border-t border-line">
                <td className="px-2 py-2"><Link className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/customers/${customer.id}`}>{customer.displayName}</Link></td>
                <td className="px-2 py-2">{customer.kind}</td>
                <td className="px-2 py-2">{customer.status}</td>
                <td className="px-2 py-2">{customer.email}</td>
                <td className="px-2 py-2">{customer.phone}</td>
                {listed.columns.map((column) => <td key={column.id} className="px-2 py-2">{listed.values[customer.id]?.[column.id] ?? ""}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {listed.rows.length === 0 ? <p className="mt-4 text-sm text-ink/60">No customers match this view. The count above is the stored total for these filters.</p> : null}
      </div>
      <p className="mt-4 text-sm text-ink/60">Page {listed.page} of {listed.pageCount}</p>
      <div className="mt-2 flex gap-3 text-sm">
        {listed.page > 1 ? <Link href={`/crm/customers?${new URLSearchParams({ ...Object.fromEntries(query), page: String(listed.page - 1) })}`}>Previous</Link> : null}
        {listed.page < listed.pageCount ? <Link href={`/crm/customers?${new URLSearchParams({ ...Object.fromEntries(query), page: String(listed.page + 1) })}`}>Next</Link> : null}
      </div>
    </main>
  );
}
