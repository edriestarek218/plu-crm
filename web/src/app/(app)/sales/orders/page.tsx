import { redirect } from "next/navigation";
import { IdempotencyField } from "@/components/idempotency-field";
import { SalesNav } from "@/components/sales-nav";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listExternalOrders, salesOverview } from "@/server/sales/operations";
import { recordOrderAction } from "@/app/sales-actions";

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; department?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const overview = await salesOverview(session);
  const rows = await listExternalOrders(session, { department: params.department });
  if (!overview || !rows) redirect("/denied");
  const canWrite = hasGrant(session, "sales.orders", "write");
  return (
    <main className="mx-auto max-w-5xl">
      <SalesNav current="/sales/orders" departments={overview.departments} />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Order references</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">A reference records what an external system says. Status stays requested until that source explicitly confirms the order. PLU does not reserve inventory.</p>
      {params.error ? <p className="mt-4 rounded border border-line bg-porcelain px-3 py-2 text-sm">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      {canWrite ? (
        <form action={recordOrderAction} className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
          <IdempotencyField />
          <label className="grid gap-1 text-sm">Source application<input name="sourceSystem" required className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">External order ID<input name="externalOrderId" required className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Department<input name="department" list="sales-departments" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Customer ID<input name="customerId" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Lead ID<input name="leadId" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Order date<input name="orderDate" type="date" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Authorized value<input name="authorizedValue" inputMode="decimal" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Execution status<input name="executionStatus" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Invoice reference<input name="invoiceReference" className="rounded border border-line px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Source version<input name="sourceVersion" className="rounded border border-line px-3 py-2" /></label>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="authoritative" value="1" /> This response is authoritative</label>
          <label className="grid gap-1 text-sm">Status
            <select name="orderStatus" defaultValue="requested" className="rounded border border-line bg-white px-3 py-2">
              <option value="requested">Requested</option>
              <option value="acknowledged">Acknowledged</option>
              <option value="confirmed">Confirmed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </label>
          <div className="sm:col-span-2"><SubmitButton label="Save reference" /></div>
          <datalist id="sales-departments">{overview.departments.map((department) => <option key={department.id} value={department.name} />)}</datalist>
        </form>
      ) : null}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead><tr className="border-b border-line text-ink/60"><th className="py-2">Source</th><th>Order</th><th>Department</th><th>Status</th><th>Authoritative</th><th>Invoice reference</th></tr></thead>
          <tbody>
            {rows.length === 0 ? <tr><td className="py-6 text-ink/60" colSpan={6}>No order references in this view.</td></tr> : rows.map((row) => (
              <tr key={row.id} className="border-b border-line/70">
                <td className="py-2">{row.sourceSystem}</td>
                <td>{row.externalOrderId}</td>
                <td>{row.department}</td>
                <td>{row.orderStatus}</td>
                <td>{row.authoritative ? "Yes" : "No"}</td>
                <td>{row.invoiceReference}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
