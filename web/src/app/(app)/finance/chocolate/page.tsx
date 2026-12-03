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
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Chocolate sales</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Each row is a product line. Quantity and Net Sales EGP are stored as imported. They are not multiplied, and they are not added to invoice revenue. The source line-total and boxes-and-trays formulas stay unpublished.</p>
      <p className="mt-3 text-sm"><Link className="text-leaf underline decoration-gold underline-offset-4" href="/exchange/template?dataset=chocolate_sales_line">Download an empty chocolate template</Link></p>
      {rows.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No chocolate lines are stored.</p> : null}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-start">
              <th className="px-2 py-2">Invoice</th>
              <th className="px-2 py-2">Product</th>
              <th className="px-2 py-2">Quantity</th>
              <th className="px-2 py-2">Net sales</th>
              <th className="px-2 py-2">Salesperson</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line/70">
                <td className="px-2 py-2">{row.invoiceNumber}</td>
                <td className="px-2 py-2">{row.productName}</td>
                <td className="px-2 py-2" dir="ltr">{row.quantity ?? "—"}</td>
                <td className="px-2 py-2" dir="ltr">{row.netSales ?? "—"}</td>
                <td className="px-2 py-2">{row.salesperson}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
