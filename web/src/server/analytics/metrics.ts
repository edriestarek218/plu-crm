import { sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { organizations } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { comparisonRange, reportingRange, type Range } from "./periods";

export type MetricCard = {
  id: string;
  label: string;
  labelAr: string;
  definition: string;
  value: number;
  comparison: number | null;
  direction: "up" | "down" | "neutral";
  href: string;
  series: { day: string; n: number }[];
};

async function countBetween(table: string, start: Date, end: Date) {
  const rows = await currentDb().execute(sql`
    select count(*)::int as n from ${sql.raw(table)}
    where organization_id = app_current_org() and created_at >= ${start.toISOString()}::timestamptz and created_at < ${end.toISOString()}::timestamptz
  `);
  const list = rows as unknown as { n: number }[];
  return Number(list[0]?.n ?? 0);
}

async function series(table: string, range: Range, timeZone: string) {
  const rows = await currentDb().execute(sql`
    select to_char(timezone(${timeZone}, created_at), 'YYYY-MM-DD') as day, count(*)::int as n
    from ${sql.raw(table)}
    where organization_id = app_current_org() and created_at >= ${range.start.toISOString()}::timestamptz and created_at < ${range.end.toISOString()}::timestamptz
    group by 1 order by 1
  `);
  const list = rows as unknown as { day: string; n: number }[];
  return list.map((row) => ({ day: row.day, n: Number(row.n) }));
}

function card(id: string, label: string, labelAr: string, definition: string, value: number, comparison: number | null, href: string, points: { day: string; n: number }[], positiveDown = false): MetricCard {
  return { id, label, labelAr, definition, value, comparison, direction: positiveDown ? "down" : "up", href, series: points };
}

export async function analyticsReport(session: Session, rangeKey: string) {
  if (!session.organizationId) return null;
  return withTenant(session, async () => {
    const [org] = await currentDb().select().from(organizations).where(sql`${organizations.id} = ${session.organizationId}`).limit(1);
    const zone = org?.reportingTimezone || "UTC";
    const current = reportingRange(rangeKey, zone);
    const previous = comparisonRange(rangeKey, current, zone);
    const cards: MetricCard[] = [];
    if (hasGrant(session, "crm.customers", "read")) {
      cards.push(card("customers.created", "Customers created", "عملاء جدد", "Customers whose record was created in the selected period. This is not a historical active-customer reconstruction.", await countBetween("customers", current.start, current.end), await countBetween("customers", previous.start, previous.end), "/crm/customers", await series("customers", current, zone)));
    }
    if (hasGrant(session, "crm.leads", "read")) {
      cards.push(card("leads.created", "Leads created", "فرص جديدة", "Leads created in the selected period. Estimated value is not included and is not revenue.", await countBetween("leads", current.start, current.end), await countBetween("leads", previous.start, previous.end), "/crm/leads", await series("leads", current, zone)));
    }
    if (hasGrant(session, "crm.tickets", "read")) {
      cards.push(card("tickets.created", "Tickets created", "تذاكر جديدة", "Tickets created in the period. This is not a reconstructed open-ticket backlog.", await countBetween("tickets", current.start, current.end), await countBetween("tickets", previous.start, previous.end), "/crm/tickets", await series("tickets", current, zone)));
    }
    if (hasGrant(session, "crm.conversations", "read")) {
      cards.push(card("conversations.created", "Conversations created", "محادثات جديدة", "Conversations created in the period. Unread and open counts on the home page remain current snapshots.", await countBetween("conversations", current.start, current.end), await countBetween("conversations", previous.start, previous.end), "/crm/inbox", await series("conversations", current, zone)));
    }
    if (hasGrant(session, "crm.tasks", "read")) {
      cards.push(card("tasks.created", "Tasks created", "مهام جديدة", "Tasks created in the period. Overdue work on the home page is a current snapshot, not a historical trend.", await countBetween("tasks", current.start, current.end), await countBetween("tasks", previous.start, previous.end), "/crm/tasks", await series("tasks", current, zone), true));
    }
    return { zone, current, previous, cards };
  });
}
