import Link from "next/link";
import { redirect } from "next/navigation";
import { createTaskAction } from "@/app/crm-actions";
import { addChecklistItemAction, setTaskStatusAction, toggleChecklistItemAction, updateTaskAction } from "@/app/work-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { leadChoices } from "@/server/crm/leads";
import { getTask } from "@/server/crm/work";

const input = "rounded border border-line bg-white px-3 py-2";
const NEXT: Record<string, Array<[string, string]>> = {
  open: [["in_progress", "Start"], ["done", "Mark done"], ["cancelled", "Cancel"]],
  in_progress: [["done", "Mark done"], ["open", "Back to open"], ["cancelled", "Cancel"]],
  done: [["open", "Reopen"]],
  cancelled: [["open", "Reopen"]],
};

export default async function TaskPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const query = await searchParams;
  const [detail, choices] = await Promise.all([getTask(session, id), leadChoices(session)]);
  if (!detail) redirect("/denied");
  const { task } = detail;
  const canWrite = hasGrant(session, "crm.tasks", "write");
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Task · {task.status.replace("_", " ")}</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{task.title}</h1>
      <p className="mt-2 text-sm text-ink/70">
        {detail.customerName ? <Link className="text-leaf underline" href={`/crm/customers/${task.customerId}`}>{detail.customerName}</Link> : "Personal task"}
        {detail.leadNumber ? <> · <Link className="text-leaf underline" href={`/crm/leads/${task.leadId}`}>{detail.leadNumber}</Link></> : null}
        {task.parentTaskId ? <> · <Link className="text-leaf underline" href={`/crm/tasks/${task.parentTaskId}`}>Parent task</Link></> : null}
        {task.dueOn ? ` · due ${task.dueOn}` : ""}
      </p>
      {query.error ? <p className="mt-4 text-sm text-red-800">{query.error}</p> : null}
      {query.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      {canWrite ? (
        <div className="mt-4 flex flex-wrap gap-2">
          {(NEXT[task.status] ?? []).map(([status, label]) => (
            <form key={status} action={setTaskStatusAction}>
              <input type="hidden" name="id" value={task.id} />
              <input type="hidden" name="expectedVersion" value={task.recordVersion} />
              <input type="hidden" name="status" value={status} />
              <button className="rounded border border-line bg-porcelain px-3 py-1 text-sm" type="submit">{label}</button>
            </form>
          ))}
        </div>
      ) : null}

      <section className="mt-8">
        <h2 className="text-lg text-leaf">Checklist</h2>
        <ul className="mt-2 grid gap-1 text-sm">
          {detail.checklist.map((item) => (
            <li key={item.id}>
              <form action={toggleChecklistItemAction} className="flex items-center gap-2">
                <input type="hidden" name="id" value={item.id} />
                <input type="hidden" name="taskId" value={task.id} />
                <button type="submit" aria-label={item.doneAt ? `Mark "${item.body}" not done` : `Mark "${item.body}" done`} className="rounded border border-line px-2" disabled={!canWrite}>{item.doneAt ? "✓" : " "}</button>
                <span className={item.doneAt ? "text-ink/50 line-through" : ""}>{item.body}</span>
              </form>
            </li>
          ))}
          {detail.checklist.length === 0 ? <li className="text-ink/60">No checklist items.</li> : null}
        </ul>
        {canWrite ? (
          <form action={addChecklistItemAction} className="mt-2 flex gap-2">
            <input type="hidden" name="taskId" value={task.id} />
            <input name="body" required aria-label="New checklist item" className={`${input} flex-1 text-sm`} />
            <button className="rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Add</button>
          </form>
        ) : null}
      </section>

      {!task.parentTaskId ? (
        <section className="mt-8">
          <h2 className="text-lg text-leaf">Subtasks</h2>
          <ul className="mt-2 grid gap-1 text-sm">
            {detail.subtasks.map((subtask) => <li key={subtask.id}><Link className="text-leaf underline" href={`/crm/tasks/${subtask.id}`}>{subtask.title}</Link> · {subtask.status.replace("_", " ")}{subtask.dueOn ? ` · due ${subtask.dueOn}` : ""}</li>)}
            {detail.subtasks.length === 0 ? <li className="text-ink/60">No subtasks.</li> : null}
          </ul>
          {canWrite ? (
            <form action={createTaskAction} className="mt-2 grid gap-2 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
              <input type="hidden" name="parentTaskId" value={task.id} />
              <input type="hidden" name="return" value={`/crm/tasks/${task.id}`} />
              <input type="hidden" name="assignedEmployeeId" value={task.assignedEmployeeId ?? ""} />
              <label className="grid gap-1 text-sm">Subtask<input name="title" required className={input} /></label>
              <label className="grid gap-1 text-sm">Due<input type="date" name="dueOn" className={input} /></label>
              <button className="w-fit rounded bg-leaf px-3 py-2 text-sm text-white" type="submit">Add subtask</button>
            </form>
          ) : null}
        </section>
      ) : null}

      {canWrite ? (
        <form action={updateTaskAction} className="mt-8 grid gap-3 rounded-lg border border-line bg-porcelain p-4 sm:grid-cols-2">
          <input type="hidden" name="id" value={task.id} />
          <input type="hidden" name="expectedVersion" value={task.recordVersion} />
          <label className="grid gap-1 text-sm sm:col-span-2">Title<input name="title" required defaultValue={task.title} className={input} /></label>
          <label className="grid gap-1 text-sm">Assigned to
            <select name="assignedEmployeeId" defaultValue={task.assignedEmployeeId ?? ""} className={input}><option value="">Nobody</option>{choices.employees.map((person) => <option key={person.id} value={person.id}>{person.displayName}</option>)}</select>
          </label>
          <label className="grid gap-1 text-sm">Due<input type="date" name="dueOn" defaultValue={task.dueOn ?? ""} className={input} /></label>
          <label className="grid gap-1 text-sm">Priority
            <select name="priority" defaultValue={task.priority} className={input}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option></select>
          </label>
          <label className="grid gap-1 text-sm sm:col-span-2">Description<textarea name="description" defaultValue={task.description} className={`${input} min-h-20`} /></label>
          <label className="grid gap-1 text-sm sm:col-span-2">Notes<textarea name="notes" defaultValue={task.notes} className={`${input} min-h-20`} /></label>
          <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Save task</button>
        </form>
      ) : null}
    </main>
  );
}
