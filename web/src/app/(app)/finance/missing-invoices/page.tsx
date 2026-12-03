import Link from "next/link";
import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { getSession } from "@/server/auth";
import { listExpected, listReconciliation } from "@/server/finance/controls";

export default async function MissingInvoicesPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const expected = await listExpected(session);
  const cases = await listReconciliation(session);
  if (!expected) redirect("/denied");
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance/missing-invoices" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Missing invoice control</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Expected invoices come only from an explicit import. The absence of a ledger row does not create one. An imported match count of one is evidence, not finance approval. Manager approval is stored as a legacy reference and is not required.</p>
      <p className="mt-3 text-sm"><Link className="text-leaf underline decoration-gold underline-offset-4" href="/exchange/template?dataset=expected_invoice">Download an empty expected-invoice template</Link></p>
      {expected.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm">No expected invoices are stored.</p> : null}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead>
            <tr className="border-b border-line text-start">
              <th className="px-2 py-2">Reference</th>
              <th className="px-2 py-2">Department</th>
              <th className="px-2 py-2">Lead</th>
              <th className="px-2 py-2">Expected amount</th>
              <th className="px-2 py-2">Imported match count</th>
              <th className="px-2 py-2">Case</th>
            </tr>
          </thead>
          <tbody>
            {expected.map((row) => {
              const match = cases?.find((item) => item.expectedInvoiceId === row.id);
              return (
                <tr key={row.id} className="border-b border-line/70">
                  <td className="px-2 py-2">{row.expectedReference}</td>
                  <td className="px-2 py-2">{row.department}</td>
                  <td className="px-2 py-2">{row.leadReference}</td>
                  <td className="px-2 py-2" dir="ltr">{row.expectedAmount ?? "—"}</td>
                  <td className="px-2 py-2">{row.importedMatchCount ?? "—"}</td>
                  <td className="px-2 py-2">{match?.state ?? "not scanned"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </main>
  );
}
