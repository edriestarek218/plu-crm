import Link from "next/link";

const SECTIONS = [
  {
    href: "/finance",
    label: "Home",
    match: ["/finance"],
    blurb: "Counts at a glance",
  },
  {
    href: "/finance/invoices",
    label: "Invoice ledger",
    match: ["/finance/invoices", "/finance/chocolate"],
    blurb: "Flowers, Events, chocolate lines",
  },
  {
    href: "/finance/exceptions",
    label: "Review queue",
    match: ["/finance/exceptions", "/finance/missing-invoices", "/finance/reconciliation"],
    blurb: "Exceptions, missing, matching",
  },
  {
    href: "/finance/signoff",
    label: "Approvals",
    match: ["/finance/signoff"],
    blurb: "Explicit finance sign-off",
  },
  {
    href: "/finance/reports",
    label: "Trends",
    match: ["/finance/reports"],
    blurb: "Period comparisons",
  },
] as const;

function sectionFor(current: string) {
  const path = current.split("?")[0];
  return SECTIONS.find((section) => section.match.some((item) => path === item || path.startsWith(`${item}/`))) ?? SECTIONS[0];
}

export function FinanceNav({ current }: { current: string }) {
  const active = sectionFor(current);
  const path = current.split("?")[0];
  const showInvoiceFilters = active.label === "Invoice ledger";
  const showControlFilters = active.label === "Review queue";
  return (
    <div className="mb-6 grid gap-3">
      <nav className="flex gap-2 overflow-x-auto text-sm" aria-label="Finance">
        {SECTIONS.map((section) => (
          <Link
            key={section.href}
            href={section.href}
            title={section.blurb}
            className={`interactive whitespace-nowrap rounded-lg px-3 py-1.5 ${active.href === section.href ? "bg-leaf text-white" : "bg-porcelain text-ink"}`}
            aria-current={active.href === section.href ? "page" : undefined}
          >
            {section.label}
          </Link>
        ))}
      </nav>
      {showInvoiceFilters ? (
        <nav className="flex flex-wrap gap-2 text-xs" aria-label="Ledger views">
          {[
            ["/finance/invoices", "All invoices"],
            ["/finance/invoices?department=Flowers", "Flowers"],
            ["/finance/invoices?department=Events", "Events"],
            ["/finance/chocolate", "Chocolate product lines"],
          ].map(([href, label]) => (
            <Link
              key={href}
              href={href}
              className={`rounded-md px-2.5 py-1 ${current === href || (href.includes("department=") && current === href) ? "bg-white text-leaf shadow-sm" : "text-ink/70"}`}
            >
              {label}
            </Link>
          ))}
        </nav>
      ) : null}
      {showControlFilters ? (
        <nav className="flex flex-wrap gap-2 text-xs" aria-label="Review views">
          {[
            ["/finance/exceptions", "Open exceptions"],
            ["/finance/exceptions/duplicates", "Duplicate resolution"],
            ["/finance/missing-invoices", "Expected / missing"],
            ["/finance/reconciliation", "Match status"],
          ].map(([href, label]) => (
            <Link key={href} href={href} className={`rounded-md px-2.5 py-1 ${path === href ? "bg-white text-leaf shadow-sm" : "text-ink/70"}`}>
              {label}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
