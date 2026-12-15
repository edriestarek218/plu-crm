import { redirect } from "next/navigation";
import { saveRoutingRuleAction, saveStageAutomationAction } from "@/app/work-actions";
import { getSession } from "@/server/auth";
import { listStageAutomations, REQUIRABLE_FIELDS } from "@/server/crm/automation";
import { listRoutingRules } from "@/server/crm/routing";

const input = "rounded border border-line bg-white px-3 py-2";
const MODES = [["manual", "Manual (nobody is picked)"], ["round_robin", "Round robin"], ["least_open", "Fewest open leads"]] as const;

export default async function AutomationPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [routing, stages] = await Promise.all([listRoutingRules(session), listStageAutomations(session)]);
  if (!routing || !stages) redirect("/denied");
  const params = await searchParams;
  return (
    <main className="mx-auto max-w-5xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Administration</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Lead routing and stage automation</h1>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}

      <section className="mt-6">
        <h2 className="text-lg text-leaf">Lead routing</h2>
        <p className="mt-1 text-sm text-ink/75">Applies only to a new lead created without an assignee. It picks among active people in the department who can work leads.</p>
        <div className="mt-3 grid gap-2">
          {routing.map((rule) => (
            <form key={rule.departmentId} action={saveRoutingRuleAction} className="flex flex-wrap items-end gap-3 rounded-lg border border-line bg-porcelain p-3 text-sm">
              <input type="hidden" name="departmentId" value={rule.departmentId} />
              <span className="min-w-40 font-medium">{rule.department}</span>
              <label className="grid gap-1">Mode<select name="mode" defaultValue={rule.mode} className={input}>{MODES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <button className="rounded bg-leaf px-3 py-2 text-white" type="submit">Save</button>
            </form>
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-lg text-leaf">Stage automation</h2>
        <p className="mt-1 text-sm text-ink/75">When a lead enters a stage: require fields first, create a task for the lead&apos;s assignee (once while it is open), and notify the people set in notification rules.</p>
        <div className="mt-3 grid gap-3">
          {stages.map(({ stage, pipelineName, automation }) => (
            <form key={stage.id} action={saveStageAutomationAction} className="grid gap-2 rounded-lg border border-line bg-porcelain p-3 text-sm">
              <input type="hidden" name="stageId" value={stage.id} />
              <p className="font-medium">{pipelineName} · {stage.name}</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="grid gap-1">Task to create<input name="createTaskTitle" defaultValue={automation?.createTaskTitle ?? ""} placeholder="None" className={input} /></label>
                <label className="grid gap-1">Due after (days)<input name="createTaskDueDays" inputMode="numeric" defaultValue={automation?.createTaskDueDays ?? ""} className={input} /></label>
                <div className="grid content-end gap-1">
                  <label className="flex items-center gap-2"><input type="checkbox" name="notify" defaultChecked={automation?.notify ?? false} /> Notify on entry</label>
                  <label className="flex items-center gap-2"><input type="checkbox" name="active" defaultChecked={automation?.active ?? true} /> Active</label>
                </div>
              </div>
              <fieldset className="flex flex-wrap gap-3">
                <legend className="mb-1">Required before entering</legend>
                {Object.entries(REQUIRABLE_FIELDS).map(([key, field]) => (
                  <label key={key} className="flex items-center gap-1"><input type="checkbox" name="requiredFields" value={key} defaultChecked={automation?.requiredFields.includes(key) ?? false} /> {field.label}</label>
                ))}
              </fieldset>
              <button className="w-fit rounded bg-leaf px-3 py-2 text-white" type="submit">Save</button>
            </form>
          ))}
        </div>
      </section>
    </main>
  );
}
