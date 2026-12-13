import Link from "next/link";
import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { canSeeFinance, getSession } from "@/server/auth";
import { listChocolate } from "@/server/finance/controls";

export default async function ChocolatePage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSeeFinance(session)) redirect("/denied");
  const rows = await listChocolate(session);
  if (!rows) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/chocolate" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Chocolate product lines</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        These are product lines sold with chocolate (invoice #, product, qty, net sales). They are <strong>not</strong> Flowers/Events sales invoices and are <strong>never</strong> added into invoice gross profit. Line total = quantity × net sales. Boxes & trays use an English product-name match.
      </p>
      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        <Link className="rounded-md border border-line bg-white px-3 py-2" href="/finance/invoices">
          Back to invoice ledger
        </Link>
        <Link className="rounded-md border border-line bg-white px-3 py-2" href="/exchange">
          Import / export center
        </Link>
        <Link className="rounded-md border border-dashed border-leaf px-3 py-2 text-leaf" href="/exchange/template?dataset=chocolate_sales_line">
          Empty chocolate template
        </Link>
      </div>
      {rows.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No chocolate lines stored.</p> : null}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-start">
              <th className="px-2 py-2">Invoice</th>
              <th className="px-2 py-2">Product</th>
              <th className="px-2 py-2">Qty</th>
              <th className="px-2 py-2">Net sales</th>
              <th className="px-2 py-2">Line total</th>
              <th className="px-2 py-2">Boxes & trays</th>
              <th className="px-2 py-2">Salesperson</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line/70">
                <td className="px-2 py-2">{row.invoiceNumber}</td>
                <td className="px-2 py-2">{row.productName}</td>
                <td className="px-2 py-2" dir="ltr">
                  {row.quantity ?? "—"}
                </td>
                <td className="px-2 py-2" dir="ltr">
                  {row.netSales ?? "—"}
                </td>
                <td className="px-2 py-2" dir="ltr">
                  {row.lineTotal ?? "—"}
                </td>
                <td className="px-2 py-2" dir="ltr">
                  {row.boxesTraysRevenue ?? "—"}
                </td>
                <td className="px-2 py-2">{row.salesperson}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
