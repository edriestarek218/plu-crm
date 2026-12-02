import { cookies } from "next/headers";
import { desc, eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { addEquationTestAction, approveEquationAction, previewEquationAction, publishAction, runTestsAction, saveDraftAction } from "@/app/actions";
import { ExpressionBuilder } from "@/components/expression-builder";
import { getSession, isOwner } from "@/server/auth";
import { currentDb, withTenant } from "@/server/tenant";
import {
  calculationResults,
  datasets,
  fields,
  formulaDependencies,
  formulaEvents,
  formulaTestCases,
  formulaVersions,
  formulas,
} from "@/server/db/schema";

type TestRow = { description: string; expected: string; actual: string; passed: boolean };
type PreviewPayload = { changed: number; locked: number; rows: { recordId: string; fieldKey: string; before: string | null; after: string }[] };

export default async function EquationPage({
  params,
  searchParams,
}: {
  params: Promise<{ key: string }>;
  searchParams: Promise<{ error?: string; draft?: string; published?: string; approved?: string; tests?: string; preview?: string; test?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!isOwner(session)) redirect("/denied");
  const { key } = await params;
  const query = await searchParams;
  const arabic = (await cookies()).get("plu_dir")?.value === "rtl";
  const loaded = await withTenant(session, async () => {
    const [formula] = await currentDb().select().from(formulas).where(eq(formulas.key, key)).limit(1);
    if (!formula) return null;
    const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.id, formula.datasetId)).limit(1);
    const versions = await currentDb().select().from(formulaVersions).where(eq(formulaVersions.formulaId, formula.id)).orderBy(desc(formulaVersions.version));
    const cases = await currentDb().select().from(formulaTestCases).where(eq(formulaTestCases.formulaId, formula.id));
    const fieldRows = await currentDb().select().from(fields).where(eq(fields.datasetId, formula.datasetId));
    const versionIds = versions.map((version) => version.id);
    const dependencies = versionIds.length
      ? await currentDb().select().from(formulaDependencies).where(inArray(formulaDependencies.versionId, versionIds))
      : [];
    const events = await currentDb().select().from(formulaEvents).where(eq(formulaEvents.formulaId, formula.id)).orderBy(desc(formulaEvents.createdAt));
    const results = await currentDb().select().from(calculationResults).where(eq(calculationResults.formulaId, formula.id)).limit(8);
    return { formula, dataset, versions, cases, fieldRows, dependencies, events, results };
  });
  if (!loaded) notFound();
  const { formula, dataset, versions, cases, fieldRows, dependencies, events, results } = loaded;
  const published = versions.find((version) => version.id === formula.publishedVersionId);
  const draft = versions.find((version) => version.id === query.draft) ?? versions.find((version) => version.status === "draft");
  const approved = versions.find((version) => version.status === "approved");
  const shown = draft ?? approved ?? published ?? versions[0];
  const expression = shown?.expression ?? "";
  const refs = dependencies.filter((item) => item.versionId === shown?.id).map((item) => item.fieldKey);
  let tests: TestRow[] = [];
  if (query.tests) {
    try {
      tests = JSON.parse(query.tests) as TestRow[];
    } catch {
      tests = [];
    }
  }
  let preview: PreviewPayload | null = null;
  if (query.preview) {
    try {
      preview = JSON.parse(query.preview) as PreviewPayload;
    } catch {
      preview = null;
    }
  }

  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">{dataset?.name ?? "Dataset"}</p>
      <p className="mt-2 text-sm text-ink/70">{formula.key}</p>
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">{arabic && formula.nameAr ? formula.nameAr : formula.name}</h1>
      <p className="mt-2 text-sm leading-6">{formula.description}</p>
      <p className="mt-4 text-sm">
        Output column <span className="font-medium">{formula.outputFieldKey}</span>. Current status {formula.status}.
      </p>
      {shown ? (
        <section className="mt-4 rounded-lg border border-line bg-calc p-4 text-sm">
          <h2 className="font-medium">Source workbook</h2>
          {shown.sourceWorkbook ? (
            <p className="mt-1 text-ink/70">
              {shown.sourceWorkbook} · {shown.sourceSheet} {shown.sourceCell}
            </p>
          ) : (
            <p className="mt-1 text-ink/70">No source workbook. This version was written in Equation Studio.</p>
          )}
          {shown.originalFormula ? <pre className="mt-2 overflow-auto whitespace-pre-wrap text-xs leading-5">{shown.originalFormula}</pre> : null}
        </section>
      ) : null}
      {query.error ? <p className="mt-3 text-sm text-danger">{query.error}</p> : null}
      {query.published ? <p className="mt-3 text-sm text-leaf-deep">Published. Open records outside a locked date range were recalculated.</p> : null}
      {query.approved ? <p className="mt-3 text-sm text-leaf-deep">Approved. Publication is now available for this version.</p> : null}
      {query.test ? <p className="mt-3 text-sm text-leaf-deep">Test case saved.</p> : null}

      <section className="mt-4 rounded-lg border border-line bg-porcelain p-4">
        <h2 className="font-medium">Dependencies</h2>
        {refs.length === 0 ? <p className="mt-2 text-sm text-ink/70">This version does not read another column.</p> : null}
        <ul className="mt-2 text-sm">
          {refs.map((ref) => {
            const field = fieldRows.find((item) => item.key === ref);
            return (
              <li key={ref}>
                {ref} · {field?.label ?? "Column"} · {field?.dataType ?? "unknown"} → {formula.outputFieldKey}
              </li>
            );
          })}
        </ul>
      </section>

      <form action={saveDraftAction} className="mt-4 grid gap-3">
        <input type="hidden" name="formulaKey" value={formula.key} />
        <ExpressionBuilder
          key={shown?.id ?? formula.id}
          fields={fieldRows.filter((field) => !field.archived).map((field) => ({ key: field.key, label: arabic && field.labelAr ? field.labelAr : field.label }))}
          defaultValue={expression}
        />
        <div className="flex flex-wrap gap-2">
          <button className="rounded-md border border-line bg-surface px-3 py-2 text-sm" type="submit">
            Save draft
          </button>
          <button className="rounded-md bg-ink px-3 py-2 text-sm text-white" type="submit" formAction={runTestsAction}>
            Run tests
          </button>
          <button className="rounded-md border border-line bg-white px-3 py-2 text-sm" type="submit" formAction={previewEquationAction}>
            Preview impact
          </button>
        </div>
      </form>
      {draft && draft.status === "draft" ? (
        <form action={approveEquationAction} className="mt-3 flex flex-wrap items-end gap-2">
          <input type="hidden" name="formulaKey" value={formula.key} />
          <input type="hidden" name="versionId" value={draft.id} />
          <label className="grid gap-1 text-sm">
            Approval note
            <input name="note" className="rounded-md border border-line bg-white px-2 py-2" />
          </label>
          <button className="rounded-md bg-leaf px-3 py-2 text-sm text-porcelain" type="submit">
            Approve draft {draft.version}
          </button>
        </form>
      ) : null}
      {approved ? (
        <form action={publishAction} className="mt-3">
          <input type="hidden" name="formulaKey" value={formula.key} />
          <input type="hidden" name="versionId" value={approved.id} />
          <button className="rounded-md bg-leaf px-3 py-2 text-sm text-porcelain" type="submit">
            Publish version {approved.version}
          </button>
        </form>
      ) : null}

      <h2 className="mt-8 text-lg font-medium">Test cases</h2>
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="border-b border-line text-start">
            <th className="py-2">Test</th>
            <th>Expected</th>
          </tr>
        </thead>
        <tbody>
          {cases.map((testCase) => (
            <tr key={testCase.id} className="border-b border-line">
              <td className="py-2">{testCase.description}</td>
              <td>{testCase.expectedOutput}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <form action={addEquationTestAction} className="mt-3 grid gap-2 text-sm">
        <input type="hidden" name="formulaKey" value={formula.key} />
        <label className="grid gap-1">
          Description
          <input name="description" required className="rounded-md border border-line bg-white px-2 py-2" />
        </label>
        <label className="grid gap-1">
          Expected result
          <input name="expected" required className="rounded-md border border-line bg-white px-2 py-2" />
        </label>
        <label className="grid gap-1">
          Inputs, one field per line
          <textarea name="inputs" rows={4} placeholder={"amount=1000\nrate=12.5"} className="rounded-md border border-line bg-white p-2" />
        </label>
        <button className="w-fit rounded-md border border-line px-3 py-2" type="submit">
          Add test case
        </button>
      </form>
      {tests.length ? (
        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-b border-line text-start">
              <th className="py-2">Test</th>
              <th>Expected</th>
              <th>Actual</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {tests.map((test) => (
              <tr key={test.description} className="border-b border-line">
                <td className="py-2">{test.description}</td>
                <td>{test.expected}</td>
                <td>{test.actual}</td>
                <td>{test.passed ? "Passed" : "Failed"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {preview ? (
        <section className="mt-6 rounded-lg border border-line bg-porcelain p-4 text-sm">
          <h2 className="font-medium">Impact preview</h2>
          <p className="mt-1 text-ink/70">
            {preview.changed} open result{preview.changed === 1 ? "" : "s"} would change. {preview.locked} locked row{preview.locked === 1 ? "" : "s"} would be left as approved. Nothing was written.
          </p>
          <ul className="mt-2">
            {preview.rows.map((row) => (
              <li key={`${row.recordId}-${row.fieldKey}`}>
                {row.fieldKey}: {row.before ?? "blank"} → {row.after}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <h2 className="mt-8 text-lg font-medium">Versions</h2>
      <ul className="mt-2 text-sm">
        {versions.map((version) => (
          <li key={version.id}>
            Version {version.version} · {version.status}
          </li>
        ))}
      </ul>
      <h2 className="mt-8 text-lg font-medium">Audit history</h2>
      <ul className="mt-2 text-sm">
        {events.length === 0 ? <li>No studio events yet. The original publication predates this history.</li> : null}
        {events.map((event) => (
          <li key={event.id}>
            {event.action} · {event.createdAt.toISOString()}
          </li>
        ))}
      </ul>
      <h2 className="mt-8 text-lg font-medium">Latest results</h2>
      <ul className="mt-2 text-sm">
        {results.length === 0 ? <li>No calculated result is stored for this equation yet.</li> : null}
        {results.map((result) => (
          <li key={result.id}>
            {result.status} · {result.resultText ?? result.resultNumeric ?? "blank"} · {result.calculatedAt.toISOString()}
            {result.errorMessage ? ` · ${result.errorMessage}` : ""}
          </li>
        ))}
      </ul>
    </main>
  );
}
