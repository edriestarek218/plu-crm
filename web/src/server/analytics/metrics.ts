import { and, eq, gte, inArray, lt, sql, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { hasGrant, type Session } from "../access";
import { conversations, customers, externalOrderRefs, followUps, leadStageEvents, leads, operationalEvidence, organizations, pipelineStages, tasks, tickets } from "../db/schema";
import { customerVisibility } from "../crm/customers";
import { conversationScope } from "../crm/inbox";
import { leadVisible } from "../crm/leads";
import { ticketScope } from "../crm/tickets";
import { followUpScope, taskScope } from "../crm/work";
import { ownScope } from "../sales/operations";
import { currentDb, withTenant } from "../tenant";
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

/**
 * One counted source for an analytics card. `scope` is the same row-visibility condition the
 * matching list page uses, so a viewer limited to own, team or department records gets matching counts.
 * `viaLead` joins leads because task and follow-up scope refer to the lead's assignee.
 */
type Source = { table: PgTable; time: PgColumn; scope: SQL | undefined; viaLead?: PgColumn; extra?: SQL };

function sourceQuery<T extends Record<string, unknown>>(source: Source, fields: T, start: Date, end: Date) {
  const base = currentDb().select(fields as never).from(source.table).$dynamic();
  const joined = source.viaLead ? base.leftJoin(leads, eq(leads.id, source.viaLead)) : base;
  return joined.where(and(gte(source.time, start), lt(source.time, end), source.scope, source.extra));
}

async function scopedCount(source: Source, start: Date, end: Date) {
  const rows = (await sourceQuery(source, { n: sql<number>`count(*)::int` }, start, end)) as unknown as { n: number }[];
  return Number(rows[0]?.n ?? 0);
}

async function scopedSeries(source: Source, range: Range, timeZone: string) {
  const day = sql<string>`to_char(timezone(${timeZone}, ${source.time}), 'YYYY-MM-DD')`;
  const rows = (await sourceQuery(source, { day, n: sql<number>`count(*)::int` }, range.start, range.end).groupBy(sql`1`).orderBy(sql`1`)) as unknown as { day: string; n: number }[];
  return rows.map((row) => ({ day: row.day, n: Number(row.n) }));
}

async function cardFor(source: Source, current: Range, previous: Range, zone: string, withSeries = true) {
  return {
    value: await scopedCount(source, current.start, current.end),
    comparison: await scopedCount(source, previous.start, previous.end),
    points: withSeries ? await scopedSeries(source, current, zone) : [],
  };
}

async function countNamedStage(stageName: string, leadScope: SQL | undefined, start: Date, end: Date) {
  const visibleLeads = leadScope ? inArray(leadStageEvents.leadId, currentDb().select({ id: leads.id }).from(leads).where(leadScope)) : undefined;
  const [row] = await currentDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(leadStageEvents)
    .innerJoin(pipelineStages, eq(pipelineStages.id, leadStageEvents.toStageId))
    .where(and(gte(leadStageEvents.createdAt, start), lt(leadStageEvents.createdAt, end), sql`lower(${pipelineStages.name}) = ${stageName}`, visibleLeads));
  return Number(row?.n ?? 0);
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

export async function analyticsReport(session: Session, rangeKey: string) {
  if (!session.organizationId) return null;
  return withTenant(session, async () => {
    const [org] = await currentDb().select().from(organizations).where(sql`${organizations.id} = ${session.organizationId}`).limit(1);
    const zone = org?.reportingTimezone || "UTC";
    const current = reportingRange(rangeKey, zone);
    const previous = comparisonRange(rangeKey, current, zone);
    const cards: MetricCard[] = [];
    const add = async (id: string, label: string, labelAr: string, definition: string, href: string, source: Source, options: { series?: boolean; positiveDown?: boolean } = {}) => {
      const result = await cardFor(source, current, previous, zone, options.series ?? true);
      cards.push(card(id, label, labelAr, definition, result.value, result.comparison, href, result.points, options.positiveDown));
    };
    if (hasGrant(session, "crm.customers", "read")) {
      await add("customers.created", "Customers created", "عملاء جدد", "Customers whose record was created in the selected period, limited to customers you can open. This is not a historical active-customer reconstruction.", "/crm/customers", { table: customers, time: customers.createdAt, scope: await customerVisibility(session) });
    }
    const leadScope = hasGrant(session, "crm.leads", "read") ? await leadVisible(session) : undefined;
    if (hasGrant(session, "crm.leads", "read")) {
      await add("leads.created", "Leads created", "فرص جديدة", "Leads created in the selected period, limited to leads you can open. Estimated value is not included and is not revenue.", "/crm/leads", { table: leads, time: leads.createdAt, scope: leadScope });
    }
    if (hasGrant(session, "crm.tickets", "read")) {
      await add("tickets.created", "Tickets created", "تذاكر جديدة", "Tickets created in the period, limited to tickets you can open. This is not a reconstructed open-ticket backlog.", "/crm/tickets", { table: tickets, time: tickets.createdAt, scope: await ticketScope(session) });
    }
    if (hasGrant(session, "crm.conversations", "read")) {
      await add("conversations.created", "Conversations created", "محادثات جديدة", "Conversations created in the period, limited to conversations you can open. Unread and open counts on the home page remain current snapshots.", "/crm/inbox", { table: conversations, time: conversations.createdAt, scope: await conversationScope(session) });
    }
    if (hasGrant(session, "crm.tasks", "read")) {
      const scope = await taskScope(session);
      await add("tasks.created", "Tasks created", "مهام جديدة", "Tasks created in the period, limited to tasks you can open. Overdue work on the home page is a current snapshot, not a historical trend.", "/crm/tasks", { table: tasks, time: tasks.createdAt, scope, viaLead: tasks.leadId }, { positiveDown: true });
      await add("tasks.completed", "Tasks completed", "مهام مكتملة", "Tasks whose completion timestamp falls in the period, limited to tasks you can open. This is not a performance score.", "/crm/tasks", { table: tasks, time: tasks.completedAt, scope, viaLead: tasks.leadId }, { series: false });
    }
    if (hasGrant(session, "crm.followups", "read")) {
      await add("followups.completed", "Follow-ups completed", "متابعات مكتملة", "Follow-ups whose completion timestamp falls in the period, limited to follow-ups you can open.", "/crm/follow-ups", { table: followUps, time: followUps.completedAt, scope: await followUpScope(session), viaLead: followUps.leadId }, { series: false });
    }
    if (hasGrant(session, "crm.leads", "read")) {
      const visibleLeads = leadScope ? inArray(leadStageEvents.leadId, currentDb().select({ id: leads.id }).from(leads).where(leadScope)) : undefined;
      await add("leads.transitions", "Stage transitions", "انتقالات المرحلة", "Lead stage events recorded in the period on leads you can open. Activity is not an approved score.", "/crm/leads", { table: leadStageEvents, time: leadStageEvents.createdAt, scope: visibleLeads }, { series: false });
      const won = await countNamedStage("won", leadScope, current.start, current.end);
      const lost = await countNamedStage("lost", leadScope, current.start, current.end);
      cards.push(card("leads.won", "Won", "فوز", "Moves into a pipeline stage named Won on leads you can open. The count stays zero when that stage does not exist.", won, null, "/crm/leads", []));
      cards.push(card("leads.lost", "Lost", "خسارة", "Moves into a pipeline stage named Lost on leads you can open. The count stays zero when that stage does not exist.", lost, null, "/crm/leads", []));
    }
    if (hasGrant(session, "sales.orders", "read")) {
      await add("orders.references", "Order references", "مراجع الطلبات", "External order references recorded in the period that you can open. This is not recognized revenue and does not confirm inventory.", "/sales/orders", { table: externalOrderRefs, time: externalOrderRefs.createdAt, scope: (await ownScope(session, "order")) ?? undefined }, { series: false });
    }
    if (hasGrant(session, "sales.evidence", "read")) {
      await add("sales.evidence", "Operational evidence", "أدلة تشغيلية", "Evidence rows you can open whose event time falls in the period. Counts are not KPI scores.", "/sales/evidence", { table: operationalEvidence, time: operationalEvidence.occurredAt, scope: (await ownScope(session, "evidence")) ?? undefined }, { series: false });
    }
    if (hasGrant(session, "finance.analytics", "read")) {
      const finance = await financeCards(current, previous, zone);
      cards.push(...finance);
    }    return { zone, current, previous, cards };
  });
}
