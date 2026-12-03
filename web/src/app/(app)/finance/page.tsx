import Link from "next/link";
import { redirect } from "next/navigation";
import { FinanceNav } from "@/components/finance-nav";
import { canSeeFinance, getSession } from "@/server/auth";
import { financeOverview } from "@/server/finance/controls";

export default async function FinanceHome() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canSeeFinance(session)) redirect("/denied");
  const overview = await financeOverview(session);
  if (!overview) redirect("/denied");
  const tiles = [
    [overview.invoices, "Invoice records", "/finance/invoices"],
    [overview.openExceptions, "Open exceptions", "/finance/exceptions"],
    [overview.expectedInvoices, "Expected invoices", "/finance/missing-invoices"],
    [overview.openReconciliation, "Open reconciliation", "/finance/reconciliation"],
    [overview.approved, "Approved records", "/finance/signoff"],
    [overview.chocolateLines, "Chocolate lines", "/finance/chocolate"],
  ] as const;
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance" />
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Finance operations</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Finance</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Imported invoice values, manual costs, calculated results, and explicit finance approvals stay separate. A match count does not approve an invoice. Payroll and month-end closing are not part of this workspace.</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map(([value, label, href]) => (
          <Link key={href} href={href} className="rounded-lg border border-line bg-porcelain p-4">
            <p className="text-3xl text-leaf">{value}</p>
            <p className="mt-1 text-sm">{label}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
