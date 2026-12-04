import Link from "next/link";

export function SalesNav({ current, departments }: { current: string; departments: { id: string; name: string }[] }) {
  const links = [
    ["/sales", "Overview"],
    ["/sales/orders", "Order references"],
    ["/sales/evidence", "Evidence"],
    ["/sales/handover", "Handover"],
    ["/sales/targets", "Targets"],
    ...departments.map((department) => [`/sales?department=${department.id}`, department.name] as const),
  ];
  return (
    <nav className="mb-6 flex gap-2 overflow-x-auto text-sm" aria-label="Sales">
      {links.map(([href, label]) => (
        <Link key={href} href={href} className={`whitespace-nowrap rounded-full border px-3 py-1 ${current === href ? "border-leaf bg-leaf text-white" : "border-line bg-porcelain text-ink"}`}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
