import Link from "next/link";
import { redirect } from "next/navigation";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { EQUATIONS, type EquationStatus } from "@/server/equations/catalog";

const STATUS: Record<EquationStatus, string> = {
  live: "Live",
  function: "Ready (tested)",
  draft: "Draft — needs decision",
  needs_data: "Needs data",
};

export default async function EquationsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!hasGrant(session, "performance.kpis", "read")) redirect("/denied");
  const params = await searchParams;
  const filter = params.status && params.status in STATUS ? (params.status as EquationStatus) : null;
  const rows = filter ? EQUATIONS.filter((row) => row.status === filter) : EQUATIONS;
  const counts = Object.fromEntries(Object.keys(STATUS).map((key) => [key, EQUATIONS.filter((row) => row.status === key).length]));
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50"><Link className="underline" href="/performance/kpis">KPI policies</Link></p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Equation library</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Every row of the client&apos;s CRM Equations sheet and where PLU calculates it. Drafts are previews only and are never paid or shown as official until the decision named in the note is made. Blank inputs give blank results, never zero.
      </p>
      <nav className="mt-4 flex flex-wrap gap-3 text-sm" aria-label="Filter by status">
        <Link className={filter ? "text-ink/70" : "text-leaf underline"} href="/performance/equations">All ({EQUATIONS.length})</Link>
        {(Object.keys(STATUS) as EquationStatus[]).map((key) => (
          <Link key={key} className={filter === key ? "text-leaf underline" : "text-ink/70"} href={`/performance/equations?status=${key}`}>{STATUS[key]} ({counts[key]})</Link>
        ))}
      </nav>
      <table className="mt-6 w-full text-start text-sm">
        <thead><tr className="border-b border-line text-ink/60"><th className="py-2">Row</th><th>Department</th><th>Calculation</th><th>Status</th><th>Where</th><th>Note</th></tr></thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.row} className="border-b border-line/60 align-top">
              <td className="py-2">E{row.row}</td><td>{row.department}</td><td>{row.name}</td><td>{STATUS[row.status]}</td>
              <td className="font-mono text-xs">{row.code}</td><td className="text-ink/70">{row.note ?? ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
