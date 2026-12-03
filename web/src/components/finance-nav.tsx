import Link from "next/link";

const LINKS = [
  ["/finance", "Overview"],
  ["/finance/invoices", "Sales invoices"],
  ["/finance/invoices?department=Flowers", "Flowers"],
  ["/finance/invoices?department=Events", "Events"],
  ["/finance/chocolate", "Chocolate"],
  ["/finance/exceptions", "Exceptions"],
  ["/finance/missing-invoices", "Missing invoices"],
  ["/finance/reconciliation", "Reconciliation"],
  ["/finance/signoff", "Signoff"],
  ["/finance/reports", "Reports"],
] as const;

export function FinanceNav({ current }: { current: string }) {
  return (
    <nav className="mb-6 flex gap-2 overflow-x-auto text-sm" aria-label="Finance">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} className={`whitespace-nowrap rounded-full border px-3 py-1 ${current === href ? "border-leaf bg-leaf text-white" : "border-line bg-porcelain text-ink"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
