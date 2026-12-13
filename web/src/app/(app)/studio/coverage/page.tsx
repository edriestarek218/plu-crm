import { readFileSync } from "node:fs";
import path from "node:path";
import { redirect } from "next/navigation";
import { getSession, canManageStudio } from "@/server/auth";

type SkeletonRow = {
  id: string;
  businessClass: string;
  destination: string;
  equationId: string | null;
  cells: number;
  workbook: string;
  sheet: string;
  cell: string;
  example: string;
};

type Catalog = {
  skeletons: number;
  cells: number;
  namedCatalogEntries: number;
  exactEquationLinks: number;
  note: string;
  destinations: Record<string, number>;
  classes: Record<string, number>;
  rows: SkeletonRow[];
};

function catalog(): Catalog {
  const file = path.join(process.cwd(), "src/server/data/formula-skeleton-index.json");
  return JSON.parse(readFileSync(file, "utf8")) as Catalog;
}

export default async function CoveragePage({
  searchParams,
}: {
  searchParams: Promise<{ destination?: string; q?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canManageStudio(session)) redirect("/denied");
  const params = await searchParams;
  const data = catalog();
  const destination = params.destination ?? "";
  const query = (params.q ?? "").trim().toLowerCase();
  const unresolved = ["KPI calculations", "Sales performance", "Marketing performance", "Partner calculations", "Incentive calculations", "Payroll calculations"];
  const rows = data.rows
    .filter((row) => !destination || row.destination === destination)
    .filter((row) => !query || `${row.id} ${row.businessClass} ${row.workbook} ${row.sheet} ${row.example}`.toLowerCase().includes(query))
    .slice(0, 40);

  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Configuration</p>
      <h1 className="mt-1 font-[family-name:var(--font-display)] text-4xl text-leaf">Formula coverage</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        {data.skeletons.toLocaleString("en-US")} discovered skeletons and {data.cells.toLocaleString("en-US")} formula cells stay in this index. The preliminary catalog names {data.namedCatalogEntries} business equations. {data.exactEquationLinks} skeletons are linked to a named equation by an exact expression. Similar text is not treated as the same rule.
      </p>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-ink/75">{data.note}</p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(data.destinations).map(([name, count]) => (
          <a key={name} href={`/studio/coverage?destination=${encodeURIComponent(name)}`} className="rounded-lg border border-line bg-porcelain px-4 py-3">
            <p className="font-[family-name:var(--font-display)] text-3xl text-leaf">{count}</p>
            <p className="text-sm text-ink/70">{name}</p>
          </a>
        ))}
      </div>
      <section className="mt-6 rounded-lg border border-line bg-porcelain p-4 text-sm">
        <h2 className="font-medium">Unresolved business rules</h2>
        <p className="mt-1 text-ink/70">These classes still need named catalog entries. Their expressions were not invented and were not published.</p>
        <ul className="mt-3 grid gap-1">
          {unresolved.map((name) => (
            <li key={name}>
              {name}: {(data.classes[name] ?? 0).toLocaleString("en-US")} skeletons
            </li>
          ))}
        </ul>
      </section>
      <form className="mt-6 flex flex-wrap items-end gap-3 text-sm" action="/studio/coverage">
        <label className="grid gap-1">
          Search
          <input name="q" defaultValue={params.q ?? ""} className="rounded-md border border-line bg-white px-3 py-2" />
        </label>
        {destination ? <input type="hidden" name="destination" value={destination} /> : null}
        <button className="rounded-md bg-leaf px-3 py-2 text-porcelain" type="submit">
          Search skeletons
        </button>
        {destination ? (
          <a href="/studio/coverage" className="rounded-md border border-line px-3 py-2">
            Clear filter
          </a>
        ) : null}
      </form>
      <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-porcelain">
        <table className="w-full min-w-[48rem] text-start text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-ink/55">
              <th className="px-3 py-2 text-start font-medium">Skeleton</th>
              <th className="px-3 py-2 text-start font-medium">Destination</th>
              <th className="px-3 py-2 text-start font-medium">Source</th>
              <th className="px-3 py-2 text-start font-medium">Cells</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-line/70 align-top">
                <td className="px-3 py-2">
                  <p className="font-medium">{row.id}</p>
                  <p className="text-ink/60">{row.businessClass}</p>
                  <p className="mt-1 max-w-xl break-all text-xs text-ink/70">{row.example || "No recoverable expression."}</p>
                </td>
                <td className="px-3 py-2">{row.equationId ?? row.destination}</td>
                <td className="px-3 py-2">
                  {row.workbook}
                  <span className="block text-xs text-ink/60">
                    {row.sheet} {row.cell}
                  </span>
                </td>
                <td className="px-3 py-2">{row.cells.toLocaleString("en-US")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
