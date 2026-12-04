import { readFileSync } from "node:fs";
import path from "node:path";
import Link from "next/link";
import { cookies } from "next/headers";
import { asc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { createEquationAction, lockPeriodAction, unlockPeriodAction } from "@/app/actions";
import { ExpressionBuilder } from "@/components/expression-builder";
import { ROLE_CODES } from "@/lib/field-types";
import { getSession, canManageStudio } from "@/server/auth";
import { currentDb, withTenant } from "@/server/tenant";
import { calculationPeriodLocks, datasets, fields, formulas } from "@/server/db/schema";

type SkeletonSummary = {
  skeletons: number;
  cells: number;
  namedCatalogEntries: number;
  exactEquationLinks: number;
  note: string;
  destinations: Record<string, number>;
};

function discovered(): SkeletonSummary {
  const file = path.join(process.cwd(), "src/server/data/formula-skeleton-index.json");
  const parsed = JSON.parse(readFileSync(file, "utf8")) as SkeletonSummary;
  return parsed;
}

export default async function EquationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; dataset?: string; status?: string; error?: string; locked?: string; unlocked?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canManageStudio(session)) redirect("/denied");
  const params = await searchParams;
  const arabic = (await cookies()).get("plu_dir")?.value === "rtl";
  const needle = (params.q ?? "").trim().toLowerCase();
  const loaded = await withTenant(session, async () => {
    const datasetRows = await currentDb().select().from(datasets).orderBy(asc(datasets.name));
    const formulaRows = await currentDb().select().from(formulas);
    const locks = await currentDb().select().from(calculationPeriodLocks).orderBy(asc(calculationPeriodLocks.periodStart));
    const datasetKey = params.dataset || datasetRows.find((item) => item.key === "sales_invoice")?.key || datasetRows[0]?.key || "";
    const dataset = datasetRows.find((item) => item.key === datasetKey) ?? null;
    const fieldRows = dataset ? await currentDb().select().from(fields).where(eq(fields.datasetId, dataset.id)).orderBy(asc(fields.sortOrder)) : [];
    return { datasetRows, formulaRows, locks, dataset, fieldRows };
  });
  const catalog = discovered();
  const visible = loaded.formulaRows.filter((formula) => {
    const dataset = loaded.datasetRows.find((item) => item.id === formula.datasetId);
    if (params.dataset && dataset?.key !== params.dataset) return false;
    if (params.status && formula.status !== params.status) return false;
    if (!needle) return true;
    return `${formula.key} ${formula.name} ${formula.nameAr} ${formula.description}`.toLowerCase().includes(needle);
  });
  const calculated = loaded.fieldRows.filter((field) => field.sourceKind === "calculated" && !field.archived);

  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Configuration</p>
      <h1 className="mt-1 font-[family-name:var(--font-display)] text-4xl text-leaf">Equation studio</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">
        Approved equations are draft, tested, approved, and then published. A draft does not change a result. The three invoice equations stay published until a replacement is approved.
      </p>
      {params.error ? <p className="mt-3 text-sm text-danger">{params.error}</p> : null}
      {params.locked ? <p className="mt-3 text-sm text-leaf-deep">That date range will be skipped by automatic recalculation.</p> : null}
      {params.unlocked ? <p className="mt-3 text-sm text-leaf-deep">The date range can be recalculated again.</p> : null}

      <form className="mt-6 flex flex-wrap items-end gap-3 text-sm" action="/studio/equations">
        <label className="grid gap-1">
          Search
          <input name="q" defaultValue={params.q ?? ""} className="rounded-md border border-line bg-white px-3 py-2" />
        </label>
        <label className="grid gap-1">
          Dataset
          <select name="dataset" defaultValue={params.dataset ?? ""} className="rounded-md border border-line bg-white px-3 py-2">
            <option value="">All datasets</option>
            {loaded.datasetRows.map((dataset) => (
              <option key={dataset.id} value={dataset.key}>
                {arabic && dataset.nameAr ? dataset.nameAr : dataset.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          Status
          <select name="status" defaultValue={params.status ?? ""} className="rounded-md border border-line bg-white px-3 py-2">
            <option value="">All statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
          </select>
        </label>
        <button className="rounded-md bg-ink px-3 py-2 text-white" type="submit">
          Apply
        </button>
      </form>

      <section className="mt-6">
        <h2 className="font-medium">Approved and published equations</h2>
        {visible.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-line bg-porcelain px-4 py-6 text-sm text-ink/75">No equations match this filter.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-porcelain">
            {visible.map((formula) => {
              const dataset = loaded.datasetRows.find((item) => item.id === formula.datasetId);
              return (
                <li key={formula.id} className="flex items-center justify-between gap-4 px-4 py-3">
                  <div>
                    <p className="font-medium">{arabic && formula.nameAr ? formula.nameAr : formula.name}</p>
                    <p className="text-sm text-ink/70">
                      {formula.key} · {dataset?.name ?? "Dataset"} · {formula.outputFieldKey}
                    </p>
                  </div>
                  <div className="text-end text-sm">
                    <p>{formula.status}</p>
                    <Link href={`/studio/equations/${formula.key}`} className="text-leaf-deep">
                      Open
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="mt-8 rounded-lg border border-line bg-porcelain p-4">
        <h2 className="font-medium">Discovered workbook skeletons</h2>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-ink/75">
          {catalog.skeletons.toLocaleString("en-US")} skeletons and {catalog.cells.toLocaleString("en-US")} formula cells were discovered. {catalog.namedCatalogEntries} names are in the preliminary catalog, and {catalog.exactEquationLinks} skeletons match a named expression exactly. These rows are not approved and cannot be published from this list. One unrecoverable cache covers 432,552 cells. The other 960 skeletons stay unresolved. Payroll, KPI, commission, and month-end rules stay unpublished.
        </p>
        <p className="mt-2 text-sm text-ink/70">{catalog.note}</p>
        <ul className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          {Object.entries(catalog.destinations).map(([name, count]) => (
            <li key={name} className="rounded-md border border-line bg-white px-3 py-2">
              {name}: {count.toLocaleString("en-US")}
            </li>
          ))}
        </ul>
        <Link href="/studio/coverage" className="mt-3 inline-block text-sm text-leaf-deep">
          Open the coverage index
        </Link>
      </section>

      <section className="mt-8 rounded-lg border border-line bg-porcelain p-4">
        <h2 className="font-medium">New draft</h2>
        <p className="mt-1 text-sm text-ink/70">
          The draft is saved for {loaded.dataset ? (arabic && loaded.dataset.nameAr ? loaded.dataset.nameAr : loaded.dataset.name) : "the selected dataset"}. Choose that dataset in the filter above, then write the equation here.
        </p>
        <form action={createEquationAction} className="mt-4 grid gap-3 text-sm">
          <input type="hidden" name="datasetKey" value={loaded.dataset?.key ?? ""} />
          <div className="grid gap-3 md:grid-cols-2">
            <label className="grid gap-1">
              Equation identifier
              <input name="key" required className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
            <label className="grid gap-1">
              English name
              <input name="name" required className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
            <label className="grid gap-1">
              Arabic name
              <input name="nameAr" dir="rtl" className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
            <label className="grid gap-1">
              Description
              <input name="description" className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
            <label className="grid gap-1">
              Existing calculated column
              <select name="outputFieldKey" className="rounded-md border border-line bg-white px-2 py-2">
                <option value="">Create a new column</option>
                {calculated.map((field) => (
                  <option key={field.id} value={field.key}>
                    {arabic && field.labelAr ? field.labelAr : field.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1">
              New column key
              <input name="outputKey" className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
            <label className="grid gap-1">
              New column label
              <input name="outputLabel" className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
            <label className="grid gap-1">
              Result type
              <select name="outputType" defaultValue="decimal" className="rounded-md border border-line bg-white px-2 py-2">
                <option value="decimal">Decimal</option>
                <option value="currency">Currency</option>
                <option value="percentage">Percentage points</option>
                <option value="integer">Integer</option>
                <option value="text">Text</option>
                <option value="boolean">Yes / no</option>
              </select>
            </label>
          </div>
          <fieldset className="grid gap-2">
            <legend className="text-sm">Who can see the result</legend>
            {ROLE_CODES.map((role) => (
              <label key={role} className="flex items-center gap-2">
                <input name={`read_${role}`} type="checkbox" defaultChecked={role === "owner" || role === "finance"} />
                {role}
              </label>
            ))}
          </fieldset>
          <ExpressionBuilder
            fields={loaded.fieldRows.filter((field) => !field.archived).map((field) => ({ key: field.key, label: field.label }))}
            defaultValue=""
          />
          <p className="text-xs leading-5 text-ink/60">
            Same-dataset count_where and sum_where match rows on the fields you name. Cross-dataset lookups, employee rollups, department rollups, and date-period calculations are not available. percent() turns percentage points into a fraction for arithmetic. Multiply that fraction by 100 before storing a percentage column. Multiply an amount by percent(rate), not by the points themselves.
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="grid gap-1">
              Source workbook
              <input name="sourceWorkbook" className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
            <label className="grid gap-1">
              Source sheet
              <input name="sourceSheet" className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
            <label className="grid gap-1">
              Source cell
              <input name="sourceCell" className="rounded-md border border-line bg-white px-2 py-2" />
            </label>
          </div>
          <button className="w-fit rounded-md bg-leaf px-3 py-2 text-porcelain" type="submit">
            Save draft
          </button>
        </form>
      </section>

      <section className="mt-8 rounded-lg border border-line bg-porcelain p-4">
        <h2 className="font-medium">Locked date ranges</h2>
        <p className="mt-1 text-sm text-ink/70">
          Automatic recalculation skips invoice rows whose order date falls in a locked range and keeps the approved result. This is not a payroll close and not an approval workflow.
        </p>
        <ul className="mt-3 grid gap-2 text-sm">
          {loaded.locks.length === 0 ? <li>No date range is locked.</li> : null}
          {loaded.locks.map((lock) => (
            <li key={lock.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-white px-3 py-2">
              <span>
                {lock.datasetKey}: {lock.periodStart} to {lock.periodEnd}
                {lock.note ? ` · ${lock.note}` : ""}
              </span>
              <form action={unlockPeriodAction}>
                <input type="hidden" name="lockId" value={lock.id} />
                <button className="rounded-md border border-line px-2 py-1" type="submit">
                  Remove lock
                </button>
              </form>
            </li>
          ))}
        </ul>
        <form action={lockPeriodAction} className="mt-4 flex flex-wrap items-end gap-3 text-sm">
          <label className="grid gap-1">
            Dataset
            <select name="datasetKey" className="rounded-md border border-line bg-white px-2 py-2">
              {loaded.datasetRows.map((dataset) => (
                <option key={dataset.id} value={dataset.key}>
                  {dataset.name}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            Start
            <input name="periodStart" type="date" required className="rounded-md border border-line bg-white px-2 py-2" />
          </label>
          <label className="grid gap-1">
            End
            <input name="periodEnd" type="date" required className="rounded-md border border-line bg-white px-2 py-2" />
          </label>
          <label className="grid gap-1">
            Note
            <input name="note" className="rounded-md border border-line bg-white px-2 py-2" />
          </label>
          <button className="rounded-md border border-line bg-white px-3 py-2" type="submit">
            Lock range
          </button>
        </form>
      </section>
    </main>
  );
}
