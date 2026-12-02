import { redirect } from "next/navigation";
import { completeTaskAction, createTaskAction } from "@/app/crm-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { leadChoices } from "@/server/crm/leads";
import { listTasks } from "@/server/crm/work";

const VIEWS = [["open", "Open"], ["mine", "Mine"], ["today", "Today"], ["upcoming", "Upcoming"], ["overdue", "Overdue"], ["done", "Completed"]] as const;

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ view?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const [listed, choices] = await Promise.all([listTasks(session, { view: params.view }), leadChoices(session)]);
  if (!listed) redirect("/denied");
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Tasks</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Tasks</h1>
      <p className="mt-3 text-sm text-ink/70">Due dates use the organization reporting timezone. Today is {listed.today}. No external reminders are sent.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <nav className="mt-4 flex flex-wrap gap-3 text-sm" aria-label="Task views">
        {VIEWS.map(([key, label]) => <a key={key} className={params.view === key || (!params.view && key === "open") ? "text-leaf underline" : "text-ink/70"} href={`/crm/tasks?view=${key}`}>{label}</a>)}
      </nav>
      <ul className="mt-6 grid gap-3">
        {listed.rows.map(({ task, customerName, leadTitle }) => (
          <li key={task.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <p className="font-medium">{task.title}</p>
            <p className="text-ink/70">{customerName} {leadTitle ? `· ${leadTitle}` : ""} {task.dueOn ? `· due ${task.dueOn}` : ""}</p>
            {task.status === "open" && hasGrant(session, "crm.tasks", "write") ? (
              <form action={completeTaskAction} className="mt-2"><input type="hidden" name="id" value={task.id} /><button className="underline" type="submit">Mark complete</button></form>
            ) : null}
          </li>
        ))}
        {listed.rows.length === 0 ? <li className="text-sm text-ink/60">No tasks in this view.</li> : null}
      </ul>
      {hasGrant(session, "crm.tasks", "write") ? (
        <form action={createTaskAction} className="mt-8 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="return" value="/crm/tasks" />
          <label className="grid gap-1 text-sm sm:col-span-2">Title<input name="title" required className="rounded border border-line bg-white px-3 py-2" /></label>
          <label className="grid gap-1 text-sm">Customer
            <select name="customerId" className="rounded border border-line bg-white px-3 py-2"><option value="">None</option>{choices.customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.displayName}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm">Lead
            <select name="leadId" className="rounded border border-line bg-white px-3 py-2"><option value="">None</option>{choices.leads.map((lead) => <option key={lead.id} value={lead.id}>{lead.businessNumber} · {lead.title}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm">Due<input type="date" name="dueOn" className="rounded border border-line bg-white px-3 py-2" /></label>
          <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Create task</button>
        </form>
      ) : null}
    </main>
  );
}
