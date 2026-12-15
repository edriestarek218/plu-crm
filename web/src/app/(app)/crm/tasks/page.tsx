import Link from "next/link";
import { redirect } from "next/navigation";
import { completeTaskAction, createTaskAction } from "@/app/crm-actions";
import { RecordSearch } from "@/components/record-search";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listTasks } from "@/server/crm/work";

const VIEWS = [["open", "Open"], ["mine", "Mine"], ["today", "Today"], ["upcoming", "Upcoming"], ["overdue", "Overdue"], ["done", "Completed"]] as const;

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ view?: string; assigned?: string; error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const listed = await listTasks(session, { view: params.view, assigned: params.assigned });
  if (!listed) redirect("/denied");
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Tasks</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Tasks</h1>
      <p className="mt-3 text-sm text-ink/70">Due dates use the organization reporting timezone. Today is {listed.today}. No external reminders are sent.</p>
      <p className="mt-3 flex flex-wrap gap-4 text-sm">
        {/* A file download, not a page: a plain link so the browser saves it. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        {hasGrant(session, "crm.tasks", "export") ? <a className="text-leaf underline decoration-gold underline-offset-4" href="/crm/tasks/export">Export CSV</a> : null}
        <Link className="text-leaf underline decoration-gold underline-offset-4" href="/crm/calendar">Calendar</Link>
        <Link className="text-leaf underline decoration-gold underline-offset-4" href="/crm/tasks/report">On-time report</Link>
      </p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <nav className="mt-4 flex flex-wrap gap-3 text-sm" aria-label="Task views">
        {VIEWS.map(([key, label]) => <a key={key} className={params.view === key || (!params.view && key === "open") ? "text-leaf underline" : "text-ink/70"} href={`/crm/tasks?view=${key}${params.assigned ? `&assigned=${encodeURIComponent(params.assigned)}` : ""}`}>{label}</a>)}
      </nav>
      <ul className="mt-6 grid gap-3">
        {listed.rows.map(({ task, customerName, leadTitle }) => (
          <li key={task.id} className="rounded-lg border border-line bg-porcelain p-4 text-sm">
            <p className="font-medium"><a className="text-leaf underline decoration-gold underline-offset-4" href={`/crm/tasks/${task.id}`}>{task.title}</a>{task.status === "in_progress" ? <span className="ms-2 text-xs uppercase tracking-wide text-gold">In progress</span> : null}</p>
            <p className="text-ink/70">{customerName} {leadTitle ? `· ${leadTitle}` : ""} {task.dueOn ? `· due ${task.dueOn}` : ""}</p>
            {(task.status === "open" || task.status === "in_progress") && hasGrant(session, "crm.tasks", "write") ? (
              <form action={completeTaskAction} className="mt-2"><input type="hidden" name="id" value={task.id} /><input type="hidden" name="expectedVersion" value={task.recordVersion} /><button className="underline" type="submit">Mark complete</button></form>
            ) : null}
          </li>
        ))}
        {listed.rows.length === 0 ? <li className="text-sm text-ink/60">No tasks in this view.</li> : null}
      </ul>
      {hasGrant(session, "crm.tasks", "write") ? (
        <form action={createTaskAction} className="mt-8 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="return" value="/crm/tasks" />
          <label className="grid gap-1 text-sm sm:col-span-2">Title<input name="title" required className="rounded border border-line bg-white px-3 py-2" /></label>
          <p className="text-xs text-ink/60 sm:col-span-2">Customer and lead are optional. A task with neither is a personal task.</p>
          <RecordSearch kind="customer" name="customerId" label="Customer" />
          <RecordSearch kind="lead" name="leadId" label="Lead" />
          <label className="grid gap-1 text-sm">Due<input type="date" name="dueOn" className="rounded border border-line bg-white px-3 py-2" /></label>
          <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Create task</button>
        </form>
      ) : null}
    </main>
  );
}
