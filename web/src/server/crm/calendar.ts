import { and, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { eventDateChanges, followUps, leads, tasks } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { leadVisible } from "./leads";
import { ACTIVE_TASK, followUpScope, taskScope } from "./work";

export type CalendarItem = { id: string; date: string; kind: "task" | "follow_up" | "expected_close" | "event"; title: string; href: string };

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Dated work the caller may see in [from, to): tasks due, follow-ups scheduled, open leads' expected close, and event dates. */
export async function calendarItems(session: Session, from: string, to: string): Promise<CalendarItem[] | null> {
  if (!session.organizationId || !DATE.test(from) || !DATE.test(to) || from >= to) return null;
  return withTenant(session, async () => {
    const items: CalendarItem[] = [];
    if (hasGrant(session, "crm.tasks", "read")) {
      const rows = await currentDb().select({ id: tasks.id, date: tasks.dueOn, title: tasks.title }).from(tasks).leftJoin(leads, eq(leads.id, tasks.leadId))
        .where(and(gte(tasks.dueOn, from), lt(tasks.dueOn, to), ACTIVE_TASK, isNull(tasks.archivedAt), await taskScope(session)));
      for (const row of rows) items.push({ id: row.id, date: row.date!, kind: "task", title: row.title, href: `/crm/tasks/${row.id}` });
    }
    if (hasGrant(session, "crm.leads", "read")) {
      const followRows = await currentDb().select({ id: followUps.id, date: followUps.scheduledOn, method: followUps.method, leadId: followUps.leadId, customerId: followUps.customerId, number: leads.businessNumber })
        .from(followUps).leftJoin(leads, eq(leads.id, followUps.leadId))
        .where(and(gte(followUps.scheduledOn, from), lt(followUps.scheduledOn, to), isNull(followUps.completedAt), await followUpScope(session)));
      for (const row of followRows) {
        items.push({ id: row.id, date: row.date, kind: "follow_up", title: `Follow-up${row.method ? ` (${row.method})` : ""}${row.number ? ` ${row.number}` : ""}`, href: row.leadId ? `/crm/leads/${row.leadId}` : `/crm/customers/${row.customerId}` });
      }
      const leadRows = await currentDb().select({ id: leads.id, date: leads.expectedClose, number: leads.businessNumber, title: leads.title }).from(leads)
        .where(and(gte(leads.expectedClose, from), lt(leads.expectedClose, to), eq(leads.status, "open"), isNull(leads.archivedAt), await leadVisible(session)));
      for (const row of leadRows) items.push({ id: row.id, date: row.date!, kind: "expected_close", title: `Expected close ${row.number} ${row.title}`, href: `/crm/leads/${row.id}` });
    }
    if (hasGrant(session, "operations.date_changes", "read")) {
      const eventDate = sql<string>`coalesce(${eventDateChanges.finalDate}, ${eventDateChanges.currentEventDate})`;
      const rows = await currentDb().select({ id: eventDateChanges.id, date: eventDate, leadRef: eventDateChanges.leadRef, department: eventDateChanges.department }).from(eventDateChanges)
        .where(and(sql`${eventDate} >= ${from}::date and ${eventDate} < ${to}::date`, hasGrant(session, "operations.date_changes", "tenant") ? undefined : eq(eventDateChanges.createdBy, session.userId)));
      for (const row of rows) items.push({ id: row.id, date: row.date, kind: "event", title: `Event ${row.leadRef}${row.department ? ` (${row.department})` : ""}`, href: "/operations/date-changes" });
    }
    return items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  });
}

/** RFC 5545 text escaping. */
function escapeText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines longer than 75 octets are folded with CRLF + space. */
function fold(line: string) {
  const parts: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest) > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut)) > 75) cut--;
    parts.push(rest.slice(0, cut));
    rest = ` ${rest.slice(cut)}`;
  }
  parts.push(rest);
  return parts.join("\r\n");
}

/** All-day VEVENTs; the feed carries titles and record numbers only, never customer contact details. */
export function toIcs(items: CalendarItem[], origin: string, stamp = new Date()) {
  const dtstamp = stamp.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PLU//CRM calendar//EN", "CALSCALE:GREGORIAN"];
  for (const item of items) {
    const start = item.date.replace(/-/g, "");
    const next = new Date(`${item.date}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    lines.push(
      "BEGIN:VEVENT",
      `UID:${item.kind}-${item.id}@plu`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${next.toISOString().slice(0, 10).replace(/-/g, "")}`,
      `SUMMARY:${escapeText(item.title)}`,
      `URL:${origin}${item.href}`,
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
