import Link from "next/link";

const LINKS = [
  { href: "/operations", label: "Overview" },
  { href: "/operations/incidents", label: "Incident log" },
  { href: "/operations/date-changes", label: "Date changes" },
  { href: "/operations/quality", label: "Quality and approval" },
  { href: "/operations/materials", label: "Materials and waste" },
  { href: "/operations/training", label: "Training" },
  { href: "/sales/handover", label: "Handover" },
  { href: "/sales/evidence", label: "Evidence" },
];

export function OperationsNav({ current }: { current: string }) {
  return (
    <nav aria-label="Operations" className="mb-5 flex flex-wrap gap-2 text-sm">
      {LINKS.map((link) => (
        <Link key={link.href} href={link.href} aria-current={link.href === current ? "page" : undefined}
          className={`rounded-full border px-3 py-1 ${link.href === current ? "border-leaf bg-leaf text-white" : "border-line bg-white/70"}`}>
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
