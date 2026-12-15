import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { calendarItems } from "@/server/crm/calendar";
import { reportingDate } from "@/server/crm/leads";
import { withTenant } from "@/server/tenant";

const KIND_LABELS = { task: "Task", follow_up: "Follow-up", expected_close: "Expected close", event: "Event" } as const;

function shiftMonth(month: string, by: number) {
  const [year, value] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, value - 1 + by, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.organizationId) redirect("/denied");
  const params = await searchParams;
  const today = await withTenant(session, () => reportingDate());
  const month = /^\d{4}-\d{2}$/.test(params.month ?? "") ? params.month! : today.slice(0, 7);
  const items = await calendarItems(session, `${month}-01`, `${shiftMonth(month, 1)}-01`);
  if (!items) redirect("/denied");
  const days = new Map<string, typeof items>();
  for (const item of items) days.set(item.date, [...(days.get(item.date) ?? []), item]);
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Calendar</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">{month}</h1>
        <nav className="flex gap-3 text-sm" aria-label="Month">
          <Link className="text-leaf underline" href={`/crm/calendar?month=${shiftMonth(month, -1)}`}>Previous</Link>
          <Link className="text-leaf underline" href="/crm/calendar">This month</Link>
          <Link className="text-leaf underline" href={`/crm/calendar?month=${shiftMonth(month, 1)}`}>Next</Link>
        </nav>
      </div>
      <p className="mt-3 text-sm text-ink/75">Your tasks, follow-ups, expected closes and event dates. <a className="text-leaf underline" href={`/crm/calendar/ics?month=${month}`}>Download this month (.ics)</a> to add it to another calendar. The file holds titles and record numbers only.</p>
      <ol className="mt-6 grid gap-4">
        {[...days.entries()].map(([date, entries]) => (
          <li key={date} className={`rounded-lg border p-4 ${date === today ? "border-leaf" : "border-line"} bg-porcelain`}>
            <h2 className="text-sm font-medium">{date}{date === today ? " · today" : ""}</h2>
            <ul className="mt-2 grid gap-1 text-sm">
              {entries.map((item) => <li key={`${item.kind}-${item.id}`}><span className="text-xs uppercase tracking-wide text-gold">{KIND_LABELS[item.kind]}</span> <Link className="text-leaf underline" href={item.href}>{item.title}</Link></li>)}
            </ul>
          </li>
        ))}
        {items.length === 0 ? <li className="text-sm text-ink/60">Nothing scheduled this month.</li> : null}
      </ol>
    </main>
  );
}
