import { asc, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { reportingDate } from "../crm/leads";
import { departments, employees } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { activityRange, isUuid, reportingZone, type ActivityFilters } from "./crm-activity";

/**
 * Operational counts per employee. These are event counts, not scores, weights, or commissions.
 * Definitions and attribution rules: docs/PLU_EMPLOYEE_PERFORMANCE_REGISTRY.md.
 */
export type TeamRow = {
  employeeId: string;
  name: string;
  department: string | null;
  /** Current workload. Not period-bound. null when the viewer cannot see tenant-wide records of that kind. */
  openConversations: number | null;
  openLeads: number | null;
  openTasks: number | null;
  overdueTasks: number | null;
  /** Period-bound event counts. */
  conversationsHandled: number | null;
  humanReplies: number | null;
  humanTakeovers: number | null;
  leadsWon: number | null;
  leadsLost: number | null;
  tasksCompleted: number | null;
};

/** Supervision is limited to tenant-wide conversation supervisors and people who may read the user directory. */
export function canSuperviseTeam(session: Session) {
  return Boolean(session.organizationId) && (hasGrant(session, "crm.conversations", "tenant") || hasGrant(session, "organization.users", "read"));
}

export function teamVisibility(session: Session) {
  return {
    conversations: hasGrant(session, "crm.conversations", "read") && hasGrant(session, "crm.conversations", "tenant"),
    leads: hasGrant(session, "crm.leads", "read") && hasGrant(session, "crm.leads", "tenant"),
    // The task scope is tenant-wide only when the viewer also has tenant-wide lead visibility.
    tasks: hasGrant(session, "crm.tasks", "read") && hasGrant(session, "crm.leads", "tenant"),
  };
}

function rowsOf<T>(result: unknown): T[] {
  if (Array.isArray(result)) return result as T[];
  const rows = (result as { rows?: T[] } | null)?.rows;
  return rows ?? [];
}

export async function teamActivity(session: Session, filters: ActivityFilters) {
  if (!canSuperviseTeam(session)) return null;
  return withTenant(session, async () => {
    const db = currentDb();
    const zone = await reportingZone(session);
    const { key, current, previous, error } = activityRange(filters, zone);
    const visible = teamVisibility(session);
    const start = current.start.toISOString();
    const end = current.end.toISOString();
    const today = await reportingDate();
    const onlyEmployee = isUuid(filters.employee) ? filters.employee! : null;

    const people = await db.select({ id: employees.id, name: employees.displayName, department: departments.name })
      .from(employees)
      .leftJoin(departments, eq(departments.id, employees.departmentId))
      .orderBy(asc(employees.displayName));
    const roster = onlyEmployee ? people.filter((person) => person.id === onlyEmployee) : people;
    const base = { zone, key, current, previous, error, visible, roster: people, canSee: visible.conversations || visible.leads || visible.tasks };
    if (error) return { ...base, rows: [] as TeamRow[], aiReplies: null, unattributedHumanReplies: null };

    const map = <T extends { employee_id: string | null }>(rows: T[]) => new Map(rows.filter((row) => row.employee_id).map((row) => [row.employee_id as string, row]));

    const replies = visible.conversations ? map(rowsOf<{ employee_id: string | null; replies: number; handled: number }>(await db.execute(sql`
      select actor_employee_id as employee_id,
             count(*)::int as replies,
             count(distinct conversation_id)::int as handled
      from messages
      where organization_id = app_current_org()
        and direction = 'out' and recording_state = 'recorded' and actor_kind = 'human'
        and provenance not like 'Historical import%'
        and created_at >= ${start}::timestamptz and created_at < ${end}::timestamptz
      group by 1`))) : null;
    const unattributed = visible.conversations ? rowsOf<{ human: number; ai: number }>(await db.execute(sql`
      select count(*) filter (where actor_kind = 'human' and actor_employee_id is null)::int as human,
             count(*) filter (where actor_kind = 'ai')::int as ai
      from messages
      where organization_id = app_current_org()
        and direction = 'out' and recording_state = 'recorded'
        and provenance not like 'Historical import%'
        and created_at >= ${start}::timestamptz and created_at < ${end}::timestamptz`))[0] : null;
    const takeovers = visible.conversations ? map(rowsOf<{ employee_id: string | null; n: number }>(await db.execute(sql`
      select to_employee_id as employee_id, count(*)::int as n
      from conversation_events
      where organization_id = app_current_org()
        and kind = 'handling' and reason = 'Human takeover'
        and created_at >= ${start}::timestamptz and created_at < ${end}::timestamptz
      group by 1`))) : null;
    const openConversations = visible.conversations ? map(rowsOf<{ employee_id: string | null; n: number }>(await db.execute(sql`
      select assigned_employee_id as employee_id, count(*)::int as n
      from conversations
      where organization_id = app_current_org() and archived_at is null and status not in ('resolved', 'archived')
      group by 1`))) : null;
    const outcomes = visible.leads ? map(rowsOf<{ employee_id: string | null; won: number; lost: number }>(await db.execute(sql`
      select l.assigned_employee_id as employee_id,
             count(*) filter (where s.kind = 'won')::int as won,
             count(*) filter (where s.kind = 'lost')::int as lost
      from lead_stage_events e
      join leads l on l.id = e.lead_id
      join pipeline_stages s on s.id = e.to_stage_id
      where e.organization_id = app_current_org()
        and e.created_at >= ${start}::timestamptz and e.created_at < ${end}::timestamptz
      group by 1`))) : null;
    const openLeads = visible.leads ? map(rowsOf<{ employee_id: string | null; n: number }>(await db.execute(sql`
      select assigned_employee_id as employee_id, count(*)::int as n
      from leads
      where organization_id = app_current_org() and archived_at is null and status = 'open'
      group by 1`))) : null;
    const completed = visible.tasks ? map(rowsOf<{ employee_id: string | null; n: number }>(await db.execute(sql`
      select assigned_employee_id as employee_id, count(*)::int as n
      from tasks
      where organization_id = app_current_org() and completed_at >= ${start}::timestamptz and completed_at < ${end}::timestamptz
      group by 1`))) : null;
    const openTasks = visible.tasks ? map(rowsOf<{ employee_id: string | null; open: number; overdue: number }>(await db.execute(sql`
      select assigned_employee_id as employee_id,
             count(*)::int as open,
             count(*) filter (where due_on < ${today}::date)::int as overdue
      from tasks
      where organization_id = app_current_org() and archived_at is null and status = 'open'
      group by 1`))) : null;

    const rows: TeamRow[] = roster.map((person) => ({
      employeeId: person.id,
      name: person.name,
      department: person.department,
      openConversations: openConversations ? Number(openConversations.get(person.id)?.n ?? 0) : null,
      openLeads: openLeads ? Number(openLeads.get(person.id)?.n ?? 0) : null,
      openTasks: openTasks ? Number(openTasks.get(person.id)?.open ?? 0) : null,
      overdueTasks: openTasks ? Number(openTasks.get(person.id)?.overdue ?? 0) : null,
      conversationsHandled: replies ? Number(replies.get(person.id)?.handled ?? 0) : null,
      humanReplies: replies ? Number(replies.get(person.id)?.replies ?? 0) : null,
      humanTakeovers: takeovers ? Number(takeovers.get(person.id)?.n ?? 0) : null,
      leadsWon: outcomes ? Number(outcomes.get(person.id)?.won ?? 0) : null,
      leadsLost: outcomes ? Number(outcomes.get(person.id)?.lost ?? 0) : null,
      tasksCompleted: completed ? Number(completed.get(person.id)?.n ?? 0) : null,
    }));
    return {
      ...base,
      rows,
      aiReplies: unattributed ? Number(unattributed.ai) : null,
      unattributedHumanReplies: unattributed ? Number(unattributed.human) : null,
    };
  });
}

/** Recent assignment and handling events that involve one employee. Requires tenant-wide conversation visibility. */
export async function ownershipEvents(session: Session, employeeId: string, range: { start: Date; end: Date }, limit = 10) {
  if (!canSuperviseTeam(session) || !teamVisibility(session).conversations || !isUuid(employeeId)) return [];
  return withTenant(session, async () => rowsOf<{
    id: string; kind: string; reason: string; created_at: Date; from_employee_id: string | null; to_employee_id: string | null;
    conversation_id: string; business_number: string; subject: string;
  }>(await currentDb().execute(sql`
    select e.id, e.kind, e.reason, e.created_at, e.from_employee_id, e.to_employee_id,
           c.id as conversation_id, c.business_number, c.subject
    from conversation_events e
    join conversations c on c.id = e.conversation_id
    where e.organization_id = app_current_org()
      and e.kind in ('assignment', 'handling')
      and (e.to_employee_id = ${employeeId}::uuid or e.from_employee_id = ${employeeId}::uuid)
      and e.created_at >= ${range.start.toISOString()}::timestamptz and e.created_at < ${range.end.toISOString()}::timestamptz
    order by e.created_at desc
    limit ${sql.raw(String(Math.max(1, Math.min(50, Math.floor(limit)))))}`)));
}
