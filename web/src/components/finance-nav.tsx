import Link from "next/link";

const SECTIONS = [
  { href: "/finance", label: "Overview", match: ["/finance"] },
  { href: "/finance/invoices", label: "Invoices", match: ["/finance/invoices", "/finance/chocolate"] },
  { href: "/finance/exceptions", label: "Financial controls", match: ["/finance/exceptions", "/finance/missing-invoices", "/finance/reconciliation"] },
  { href: "/finance/signoff", label: "Approvals", match: ["/finance/signoff"] },
  { href: "/finance/reports", label: "Reports", match: ["/finance/reports"] },
] as const;

function sectionFor(current: string) {
  const path = current.split("?")[0];
  return SECTIONS.find((section) => section.match.some((item) => path === item || path.startsWith(`${item}/`))) ?? SECTIONS[0];
}

export function FinanceNav({ current }: { current: string }) {
  const active = sectionFor(current);
  const path = current.split("?")[0];
  const showInvoiceFilters = active.label === "Invoices";
  const showControlFilters = active.label === "Financial controls";
  return (
    <div className="mb-6 grid gap-3">
      <nav className="flex gap-2 overflow-x-auto text-sm" aria-label="Finance">
        {SECTIONS.map((section) => (
          <Link
            key={section.href}
            href={section.href}
            className={`interactive whitespace-nowrap rounded-lg px-3 py-1.5 ${active.href === section.href ? "bg-leaf text-white" : "bg-porcelain text-ink"}`}
            aria-current={active.href === section.href ? "page" : undefined}
          >
            {section.label}
          </Link>
        ))}
      </nav>
      {showInvoiceFilters ? (
        <nav className="flex flex-wrap gap-2 text-xs" aria-label="Invoice views">
          {[
            ["/finance/invoices", "All invoices"],
            ["/finance/invoices?department=Flowers", "Flowers"],
            ["/finance/invoices?department=Events", "Events"],
            ["/finance/chocolate", "Chocolate lines"],
          ].map(([href, label]) => (
            <Link key={href} href={href} className={`rounded-md px-2.5 py-1 ${current === href ? "bg-white text-leaf shadow-sm" : "text-ink/70"}`}>
              {label}
            </Link>
          ))}
        </nav>
      ) : null}
      {showControlFilters ? (
        <nav className="flex flex-wrap gap-2 text-xs" aria-label="Control views">
          {[
            ["/finance/exceptions", "Exceptions"],
            ["/finance/missing-invoices", "Missing invoices"],
            ["/finance/reconciliation", "Reconciliation"],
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
