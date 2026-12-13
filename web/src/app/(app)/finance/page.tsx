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
    {
      value: overview.invoices,
      label: "Total invoices",
      href: "/finance/invoices",
      hint: "Current ledger snapshot · Flowers + Events",
    },
    {
      value: overview.flowers,
      label: "Flowers invoices",
      href: "/finance/invoices?department=Flowers",
      hint: "Department filter applied",
    },
    {
      value: overview.events,
      label: "Events invoices",
      href: "/finance/invoices?department=Events",
      hint: "Department filter applied",
    },
    {
      value: overview.openExceptions,
      label: "Open exceptions",
      href: "/finance/exceptions?status=open",
      hint: "Rule-based exceptions needing action",
    },
    {
      value: overview.openDuplicateGroups,
      label: "Unresolved duplicate groups",
      href: "/finance/exceptions/duplicates?status=open",
      hint: `Blocked from approval · ${overview.resolvedDuplicateGroups} resolved · ${overview.excludedCopies} copies excluded`,
    },
    {
      value: overview.missingExpected,
      label: "Missing expected",
      href: "/finance/reconciliation?state=missing",
      hint: "Sales expectation with no Ossos match",
    },
    {
      value: overview.openReconciliation,
      label: "Unmatched reconciliation",
      href: "/finance/reconciliation",
      hint: "Any case not marked resolved",
    },
    {
      value: overview.pendingApprovals,
      label: "Pending approvals",
      href: "/finance/signoff?review=pending",
      hint: "Awaiting explicit finance sign-off",
    },
    {
      value: overview.approved,
      label: "Approved records",
      href: "/finance/signoff?review=approved",
      hint: "Explicit finance approval only",
    },
    {
      value: overview.chocolateLines,
      label: "Chocolate product lines",
      href: "/finance/chocolate",
      hint: "Separate dataset · never added to invoice GP",
    },
  ] as const;
  return (
    <main className="mx-auto max-w-5xl">
      <FinanceNav current="/finance" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Finance</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Live snapshot counts from the current organization ledger. Cards open the matching list with filters applied.
        These are not period trends — use Reports for period-based metrics. Imported amounts are not verified revenue until
        review and financial completion evidence exist. A match count does not approve an invoice.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((tile) => (
          <Link key={tile.href} href={tile.href} className="rounded-lg border border-line bg-porcelain p-4 transition hover:border-leaf/40">
            <p className="text-3xl text-leaf">{tile.value.toLocaleString("en-US")}</p>
            <p className="mt-1 text-sm font-medium">{tile.label}</p>
            <p className="mt-1 text-xs text-ink/55">{tile.hint}</p>
          </Link>
        ))}
      </div>
      <div className="mt-8 grid gap-3 text-sm leading-6 text-ink/75 md:grid-cols-2">
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="font-medium text-ink">Invoice ledger vs chocolate</p>
          <p className="mt-1">
            Sales invoices are one row per Flowers/Events order. Chocolate is a separate product-line list (quantity × net sales) and is never added into invoice gross profit.
          </p>
        </div>
        <div className="rounded-lg border border-line bg-white p-4">
          <p className="font-medium text-ink">Import / export & Equations</p>
          <p className="mt-1">
            Use <Link className="text-leaf underline" href="/exchange">Import / export</Link> for mapped file jobs. Equations live in Studio for ScorTech formula publishing — not day-to-day finance work.
          </p>
        </div>
      </div>
    </main>
  );
}
