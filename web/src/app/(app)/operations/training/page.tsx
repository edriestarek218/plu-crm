import { redirect } from "next/navigation";
import { OperationsNav } from "@/components/operations-nav";
import { SubmitButton } from "@/components/submit-button";
import { ownCompetencyStatusAction, saveCompetencyAction, signOffCompetencyAction } from "@/app/jd-actions";
import { getSession } from "@/server/auth";
import { TRAINING_LEVELS, TRAINING_STATUSES, trainingPlans } from "@/server/operations/jd";

const input = "rounded border border-line bg-white px-3 py-2";
const label = (value: string) => value.replaceAll("_", " ");

export default async function TrainingPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const plans = await trainingPlans(session);
  if (!plans) redirect("/denied");
  const query = await searchParams;
  return (
    <main className="mx-auto max-w-5xl">
      <OperationsNav current="/operations/training" />
      <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Training plan and competencies</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">Competencies per employee with level, target date and status. A manager other than the employee signs each one off before any future delegation (JD §4.5).</p>
      {query.error ? <p className="notice mt-4" data-tone="error" role="alert">{query.error}</p> : null}
      {query.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      <section className="mt-6 overflow-x-auto">
        <table className="directory-table">
          <thead><tr><th>Employee</th><th>Competency</th><th>Level</th><th>Target date</th><th>Status</th><th /></tr></thead>
          <tbody>
            {plans.rows.map(({ competency: row, employee }) => (
              <tr key={row.id}>
                <td>{employee}</td><td>{row.competency}{row.notes ? <span className="block text-xs text-ink/60">{row.notes}</span> : null}</td><td>{label(row.level)}</td><td>{row.targetOn ?? "—"}</td>
                <td><span className="pill">{label(row.status)}</span></td>
                <td className="flex flex-wrap gap-2">
                  {row.employeeId === plans.myEmployeeId && row.status !== "signed_off" ? (
                    <form action={ownCompetencyStatusAction} className="flex gap-1">
                      <input type="hidden" name="id" value={row.id} />
                      <button name="status" value="in_progress" className="rounded border border-line px-2 py-1" type="submit">In progress</button>
                      <button name="status" value="ready_for_review" className="rounded border border-line px-2 py-1" type="submit">Ready for review</button>
                    </form>
                  ) : null}
                  {plans.manager && row.employeeId !== plans.myEmployeeId && row.status !== "signed_off" ? (
                    <form action={signOffCompetencyAction}>
                      <input type="hidden" name="id" value={row.id} /><input type="hidden" name="expectedVersion" value={row.recordVersion} />
                      <SubmitButton label="Sign off" />
                    </form>
                  ) : null}
                  {plans.manager ? (
                    <details><summary className="cursor-pointer text-sm text-leaf">Edit</summary>
                      <form action={saveCompetencyAction} className="mt-2 grid gap-2 text-sm">
                        <input type="hidden" name="id" value={row.id} /><input type="hidden" name="expectedVersion" value={row.recordVersion} /><input type="hidden" name="employeeId" value={row.employeeId} />
                        <input name="competency" defaultValue={row.competency} className={input} aria-label="Competency" />
                        <select name="level" defaultValue={row.level} className={input} aria-label="Level">{TRAINING_LEVELS.map((level) => <option key={level} value={level}>{label(level)}</option>)}</select>
                        <input type="date" name="targetOn" defaultValue={row.targetOn ?? ""} className={input} aria-label="Target date" />
                        <select name="status" defaultValue={row.status === "signed_off" ? "planned" : row.status} className={input} aria-label="Status">{TRAINING_STATUSES.filter((status) => status !== "signed_off").map((status) => <option key={status} value={status}>{label(status)}</option>)}</select>
                        <input name="notes" defaultValue={row.notes} className={input} aria-label="Notes" />
                        <SubmitButton label="Save (clears any sign-off)" />
                      </form>
                    </details>
                  ) : null}
                </td>
              </tr>
            ))}
            {plans.rows.length === 0 ? <tr><td colSpan={6} className="text-ink/60">No competencies recorded.</td></tr> : null}
          </tbody>
        </table>
      </section>

      {plans.manager ? (
        <form action={saveCompetencyAction} className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-3">
          <h2 className="text-lg text-leaf sm:col-span-3">Add a competency</h2>
          <label className="grid gap-1 text-sm">Employee<select name="employeeId" required className={input}><option value="">Choose…</option>{plans.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm sm:col-span-2">Competency<input name="competency" required className={input} /></label>
          <label className="grid gap-1 text-sm">Level<select name="level" className={input}>{TRAINING_LEVELS.map((level) => <option key={level} value={level}>{label(level)}</option>)}</select></label>
          <label className="grid gap-1 text-sm">Target date<input type="date" name="targetOn" className={input} /></label>
          <label className="grid gap-1 text-sm">Status<select name="status" className={input}>{TRAINING_STATUSES.filter((status) => status !== "signed_off").map((status) => <option key={status} value={status}>{label(status)}</option>)}</select></label>
          <label className="grid gap-1 text-sm sm:col-span-3">Notes<input name="notes" className={input} /></label>
          <div><SubmitButton label="Add" /></div>
        </form>
      ) : null}
    </main>
  );
}
