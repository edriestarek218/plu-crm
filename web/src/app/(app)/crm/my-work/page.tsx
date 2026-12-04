import Link from "next/link";
import { redirect } from "next/navigation";
import { completeTaskAction } from "@/app/crm-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { myWork } from "@/server/crm/work";

type Work = NonNullable<Awaited<ReturnType<typeof myWork>>>;
type TaskItem = Work["overdue"][number];
type FollowUpItem = Work["queue"][number];

function TaskList({ rows, canComplete, today, empty }: { rows: TaskItem[]; canComplete: boolean; today: string; empty: string }) {
  if (!rows.length) return <p className="empty-state">{empty}</p>;
  return (
    <ul className="work-list">
      {rows.map(({ task, customerName, leadTitle }) => (
        <li key={task.id} className="work-row" data-state={task.status}>
          {task.status === "open" && canComplete ? (
            <form action={completeTaskAction} className="work-check">
              <input type="hidden" name="id" value={task.id} />
              <input type="hidden" name="expectedVersion" value={task.recordVersion} />
              <input type="hidden" name="return" value="/crm/my-work" />
              <button className="check-button" type="submit" aria-label={`Mark complete: ${task.title}`} title="Mark complete" />
            </form>
          ) : <span className="work-check" aria-hidden="true"><span className="check-button" data-done="true" /></span>}
          <div className="work-main">
            <p className="work-title">{task.title}</p>
            <p className="work-meta">
              {task.customerId ? <Link href={`/crm/customers/${task.customerId}`}>{customerName ?? "Customer"}</Link> : "No customer"}
              {task.leadId ? <> · <Link href={`/crm/leads/${task.leadId}`}>{leadTitle ?? "Lead"}</Link></> : null}
            </p>
          </div>
          <span className="pill" data-priority={task.priority}>{task.priority}</span>
          <span className="work-due" data-overdue={task.status === "open" && Boolean(task.dueOn) && task.dueOn! < today}>
            {task.status === "done" ? `Done ${task.completedAt ? task.completedAt.toISOString().slice(0, 10) : ""}` : task.dueOn ?? "No due date"}
          </span>
        </li>
      ))}
    </ul>
  );
}

function FollowUpList({ rows, today, empty, historical }: { rows: FollowUpItem[]; today: string; empty: string; historical?: boolean }) {
  if (!rows.length) return <p className="empty-state">{empty}</p>;
  return (
    <ul className="work-list">
      {rows.map(({ followUp, customerName, leadTitle, businessNumber }) => (
        <li key={followUp.id} className="work-row" data-state={historical ? "done" : "open"}>
          <span className="work-check" aria-hidden="true"><span className="check-button" data-done={historical ? "true" : "false"} data-kind="followup" /></span>
          <div className="work-main">
            <p className="work-title">{followUp.method || "Contact attempt"}{historical && followUp.outcome ? ` — ${followUp.outcome}` : ""}</p>
            <p className="work-meta">
              {followUp.customerId ? <Link href={`/crm/customers/${followUp.customerId}`}>{customerName ?? "Customer"}</Link> : "No customer"}
              {followUp.leadId ? <> · <Link href={`/crm/leads/${followUp.leadId}`}>{businessNumber} {leadTitle}</Link></> : null}
              {followUp.body ? <> · {followUp.body}</> : null}
            </p>
          </div>
          <span className="pill" data-priority="followup">Follow-up</span>
          <span className="work-due" data-overdue={!historical && followUp.scheduledOn < today}>
            {historical ? `Contacted ${followUp.completedAt ? followUp.completedAt.toISOString().slice(0, 10) : followUp.scheduledOn}` : followUp.scheduledOn}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Section({ title, count, children, tone }: { title: string; count: number; children: React.ReactNode; tone?: "alert" }) {
  return (
    <section className="work-section" data-tone={tone}>
      <h2>{title}<span>{count}</span></h2>
      {children}
    </section>
  );
}

export default async function MyWorkPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const work = await myWork(session);
  if (!work) redirect("/denied");
  const canComplete = hasGrant(session, "crm.tasks", "write");
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">My Work</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">My Work</h1>
        <p className="text-sm text-ink/60">Today is {work.today}</p>
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">Tasks are things to do. Follow-ups are contact attempts, and each attempt stays in history. Due dates use the organization reporting timezone.</p>
      <p className="mt-3 flex flex-wrap gap-4 text-sm">
        {work.canTasks ? <Link className="text-leaf underline decoration-gold underline-offset-4" href="/crm/tasks">All tasks</Link> : null}
        {work.canFollowUps ? <Link className="text-leaf underline decoration-gold underline-offset-4" href="/crm/follow-ups">All follow-ups</Link> : null}
      </p>
      {params.error ? <p className="mt-4 text-sm text-red-800" role="alert">{params.error}</p> : null}
      {!work.hasEmployee ? <p className="empty-state mt-6">Your account has no employee record, so no work is assigned to you yet.</p> : (
        <div className="mt-6 grid gap-5">
          {work.canTasks ? (
            <>
              <Section title="Overdue" count={work.overdue.length} tone={work.overdue.length ? "alert" : undefined}><TaskList rows={work.overdue} canComplete={canComplete} today={work.today} empty="Nothing overdue." /></Section>
              <Section title="Today" count={work.dueToday.length}><TaskList rows={work.dueToday} canComplete={canComplete} today={work.today} empty="No tasks due today." /></Section>
              <Section title="Upcoming" count={work.upcoming.length}><TaskList rows={work.upcoming} canComplete={canComplete} today={work.today} empty="No upcoming tasks." /></Section>
            </>
          ) : null}
          {work.canFollowUps ? (
            <Section title="Follow-up queue" count={work.queue.length}>
              <FollowUpList rows={work.queue} today={work.today} empty="No follow-ups waiting." />
              <h3 className="work-subhead">Recent contact attempts</h3>
              <FollowUpList rows={work.attempts} today={work.today} historical empty="No recorded contact attempts yet." />
              <p className="work-meta mt-2"><Link href="/crm/follow-ups?view=history">Full follow-up history</Link></p>
            </Section>
          ) : null}
          {work.canTasks ? (
            <Section title="Completed (recent)" count={work.completed.length}><TaskList rows={work.completed} canComplete={false} today={work.today} empty="No completed tasks yet." /></Section>
          ) : null}
        </div>
      )}
    </main>
  );
}
