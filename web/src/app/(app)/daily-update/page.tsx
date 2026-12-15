import { redirect } from "next/navigation";
import { SubmitButton } from "@/components/submit-button";
import { submitDailyUpdateAction } from "@/app/jd-actions";
import { getSession } from "@/server/auth";
import { myDailyUpdate, teamDailyUpdates } from "@/server/daily-updates";

const input = "rounded border border-line bg-white px-3 py-2";

export default async function DailyUpdatePage({ searchParams }: { searchParams: Promise<{ date?: string; department?: string; error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const [mine, team] = await Promise.all([myDailyUpdate(session), teamDailyUpdates(session, { date: query.date, departmentId: query.department })]);
  if (!mine && !team) redirect("/denied");
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">My Work</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Daily status update</h1>
      <p className="mt-3 max-w-3xl text-sm leading-6 text-ink/75">One end-of-day update per day: what is done, what is blocked and the plan for tomorrow (JD §6). Days follow the organization&apos;s reporting time zone.</p>
      {query.error ? <p className="notice mt-4" data-tone="error" role="alert">{query.error}</p> : null}
      {query.saved ? <p className="notice mt-4" data-tone="ok">Saved.</p> : null}

      {mine ? (
        mine.hasEmployee ? (
          <form action={submitDailyUpdateAction} className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4">
            <h2 className="text-lg text-leaf">Your update for {mine.workDate}{mine.update ? " (submitted, you can edit it today)" : ""}</h2>
            <label className="grid gap-1 text-sm">Completed and pending work<textarea name="done" defaultValue={mine.update?.done} className={`${input} min-h-20`} /></label>
            <label className="grid gap-1 text-sm">Blockers, delays and reasons<textarea name="blockers" defaultValue={mine.update?.blockers} className={`${input} min-h-16`} /></label>
            <label className="grid gap-1 text-sm">Follow-ups and next-day plan<textarea name="plan" defaultValue={mine.update?.plan} className={`${input} min-h-16`} /></label>
            <SubmitButton label={mine.update ? "Update" : "Submit"} />
          </form>
        ) : <p className="empty-state mt-6">Your account has no employee record, so you cannot file an update.</p>
      ) : null}

      {team ? (
        <section className="mt-8">
          <h2 className="text-lg text-leaf">Team updates for {team.workDate}</h2>
          <form method="get" className="mt-2 flex flex-wrap items-end gap-3 text-sm">
            <label className="grid gap-1">Date<input type="date" name="date" defaultValue={team.workDate} className={input} /></label>
            {team.departments.length ? (
              <label className="grid gap-1">Department
                <select name="department" defaultValue={team.departmentId ?? ""} className={input}><option value="">All</option>{team.departments.map((dept) => <option key={dept.id} value={dept.id}>{dept.name}</option>)}</select>
              </label>
            ) : null}
            <button className="rounded-full border border-leaf px-4 py-2 text-leaf" type="submit">Show</button>
          </form>
          <p className="mt-3 text-sm"><span className="text-ink/60">Missing:</span> {team.missing.length ? team.missing.map((person) => person.name).join(", ") : "Nobody"}</p>
          <ul className="mt-3 grid gap-3 text-sm">
            {team.updates.map(({ update, name }) => (
              <li key={update.id} className="rounded-lg border border-line bg-porcelain p-4">
                <p className="text-leaf">{name}</p>
                <p className="mt-1 whitespace-pre-line"><span className="text-ink/60">Done: </span>{update.done || "—"}</p>
                <p className="mt-1 whitespace-pre-line"><span className="text-ink/60">Blockers: </span>{update.blockers || "None"}</p>
                <p className="mt-1 whitespace-pre-line"><span className="text-ink/60">Plan: </span>{update.plan || "—"}</p>
              </li>
            ))}
            {team.updates.length === 0 ? <li className="text-ink/60">No updates for this day.</li> : null}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
