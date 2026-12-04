import { sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { organizations } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { activityRange, type ActivityFilters } from "./crm-activity";
import { RANGE_KEYS, comparisonRange, reportingRange, type Range } from "./periods";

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
  return countColumn(table, "created_at", start, end);
}

async function countNamedStage(stageName: string, start: Date, end: Date) {
  const rows = await currentDb().execute(sql`
    select count(*)::int as n
    from lead_stage_events e
    join pipeline_stages s on s.id = e.to_stage_id
    where e.organization_id = app_current_org()
      and e.created_at >= ${start.toISOString()}::timestamptz
      and e.created_at < ${end.toISOString()}::timestamptz
      and lower(s.name) = ${stageName}
  `);
  const list = rows as unknown as { n: number }[];
  return Number(list[0]?.n ?? 0);
}

async function countColumn(table: string, column: string, start: Date, end: Date, extra = "") {
  const rows = await currentDb().execute(sql`
    select count(*)::int as n from ${sql.raw(table)}
    where organization_id = app_current_org()
      and ${sql.raw(column)} >= ${start.toISOString()}::timestamptz
      and ${sql.raw(column)} < ${end.toISOString()}::timestamptz
      ${sql.raw(extra)}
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

async function financeCards(current: Range, previous: Range, zone: string): Promise<MetricCard[]> {
  const countEvent = async (table: string, column: string, start: Date, end: Date, extra = "") => {
    const rows = await currentDb().execute(sql`
      select count(*)::int as n from ${sql.raw(table)}
      where organization_id = app_current_org()
        and ${sql.raw(column)} >= ${start.toISOString()}::timestamptz
        and ${sql.raw(column)} < ${end.toISOString()}::timestamptz
        ${sql.raw(extra)}
    `);
    const list = rows as unknown as { n: number }[];
    return Number(list[0]?.n ?? 0);
  };
  const detected = await countEvent("finance_exceptions", "detected_at", current.start, current.end);
  const detectedPrevious = await countEvent("finance_exceptions", "detected_at", previous.start, previous.end);
  const resolved = await countEvent("finance_exceptions", "resolved_at", current.start, current.end, "and status = 'resolved'");
  const resolvedPrevious = await countEvent("finance_exceptions", "resolved_at", previous.start, previous.end, "and status = 'resolved'");
  const approved = await countEvent("finance_approvals", "created_at", current.start, current.end, "and action = 'approved'");
  const approvedPrevious = await countEvent("finance_approvals", "created_at", previous.start, previous.end, "and action = 'approved'");
  return [
    card("finance.exceptions.detected", "Exceptions detected", "استثناءات مكتشفة", "Exceptions whose detected timestamp falls in the period. This is not the current open count.", detected, detectedPrevious, "/finance/exceptions", []),
    card("finance.exceptions.resolved", "Exceptions resolved", "استثناءات مغلقة", "Exceptions resolved during the period, using the resolution timestamp.", resolved, resolvedPrevious, "/finance/exceptions", [], true),
    card("finance.approvals", "Explicit approvals", "اعتمادات مالية", "Finance approval events recorded in the period. A calculated result is not an approval.", approved, approvedPrevious, "/finance/signoff", []),
  ];
}

function card(id: string, label: string, labelAr: string, definition: string, value: number, comparison: number | null, href: string, points: { day: string; n: number }[], positiveDown = false): MetricCard {
  const delta = comparison === null ? 0 : value - comparison;
  const direction = delta === 0 ? "neutral" : delta > 0 ? (positiveDown ? "down" : "up") : positiveDown ? "up" : "down";
  return { id, label, labelAr, definition, value, comparison, direction, href, series: points };
}

export async function savedAnalyticsRange(session: Session) {
  if (!session.organizationId) return "last_30_days";
  return withTenant(session, async () => {
    const rows = await currentDb().execute(sql`
      select range_key from dashboard_preferences where user_id = ${session.userId}::uuid limit 1
    `);
    const list = rows as unknown as { range_key: string }[];
    const key = list[0]?.range_key;
    return RANGE_KEYS.includes(key as never) ? key! : "last_30_days";
  });
}

export async function rememberAnalyticsRange(session: Session, rangeKey: string) {
  if (!session.organizationId || !RANGE_KEYS.includes(rangeKey as never)) return;
  await withTenant(session, async () => {
    await currentDb().execute(sql`
      insert into dashboard_preferences (organization_id, user_id, range_key)
      values (app_current_org(), ${session.userId}::uuid, ${rangeKey})
      on conflict (organization_id, user_id) do update set range_key = excluded.range_key
    `);
  });
}

/** Finance event cards only. Requires finance.analytics:read. Used by the Owner dashboard's authorized financial section. */
export async function financeAnalytics(session: Session, filters: ActivityFilters) {
  if (!session.organizationId || !hasGrant(session, "finance.analytics", "read")) return null;
  return withTenant(session, async () => {
    const [org] = await currentDb().select().from(organizations).where(sql`${organizations.id} = ${session.organizationId}`).limit(1);
    const zone = org?.reportingTimezone || "UTC";
    const { current, previous, error } = activityRange(filters, zone);
    return { zone, current, previous, error, cards: error ? [] : await financeCards(current, previous, zone) };
  });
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
      cards.push(card("tasks.completed", "Tasks completed", "مهام مكتملة", "Tasks whose completion timestamp falls in the period. This is not a performance score.", await countColumn("tasks", "completed_at", current.start, current.end), await countColumn("tasks", "completed_at", previous.start, previous.end), "/crm/tasks", []));
    }
    if (hasGrant(session, "crm.followups", "read")) {
      cards.push(card("followups.completed", "Follow-ups completed", "متابعات مكتملة", "Follow-ups whose completion timestamp falls in the period.", await countColumn("follow_ups", "completed_at", current.start, current.end), await countColumn("follow_ups", "completed_at", previous.start, previous.end), "/crm/follow-ups", []));
    }
    if (hasGrant(session, "crm.leads", "read")) {
      cards.push(card("leads.transitions", "Stage transitions", "انتقالات المرحلة", "Lead stage events recorded in the period. Activity is not an approved score.", await countBetween("lead_stage_events", current.start, current.end), await countBetween("lead_stage_events", previous.start, previous.end), "/crm/leads", []));
      const won = await countNamedStage("won", current.start, current.end);
      const lost = await countNamedStage("lost", current.start, current.end);
      cards.push(card("leads.won", "Won", "فوز", "Moves into a pipeline stage named Won. The count stays zero when that stage does not exist.", won, null, "/crm/leads", []));
      cards.push(card("leads.lost", "Lost", "خسارة", "Moves into a pipeline stage named Lost. The count stays zero when that stage does not exist.", lost, null, "/crm/leads", []));
    }
    if (hasGrant(session, "sales.orders", "read")) {
      cards.push(card("orders.references", "Order references", "مراجع الطلبات", "External order references recorded in the period. This is not recognized revenue and does not confirm inventory.", await countBetween("external_order_refs", current.start, current.end), await countBetween("external_order_refs", previous.start, previous.end), "/sales/orders", []));
    }
    if (hasGrant(session, "sales.evidence", "read")) {
      cards.push(card("sales.evidence", "Operational evidence", "أدلة تشغيلية", "Evidence rows whose event time falls in the period. Counts are not KPI scores.", await countColumn("operational_evidence", "occurred_at", current.start, current.end), await countColumn("operational_evidence", "occurred_at", previous.start, previous.end), "/sales/evidence", []));
    }
    if (hasGrant(session, "finance.analytics", "read")) {
      const finance = await financeCards(current, previous, zone);
      cards.push(...finance);
    }
    return { zone, current, previous, cards };
  });
}
