import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { currentDb, withTenant } from "../tenant";
import { reportingDate } from "./leads";
import { taskScope } from "./work";

export type TaskReportRow = {
  employeeId: string | null;
  name: string;
  due: number;
  onTime: number;
  late: number;
  openOverdue: number;
  noDueDate: number;
  /** On time / due x 100, two decimals; null when nothing was due (blank, not 0). */
  onTimeRate: string | null;
  /** Median hours from creation to completion of tasks completed in the period; null when none. */
  medianCycleHours: string | null;
};

/**
 * B65 / E61-E63 data: per assignee, tasks due in [from, to). On time means completed on or before the due date in the
 * organization's reporting timezone. Cancelled and archived tasks are left out.
 */
export async function taskReport(session: Session, from: string, to: string): Promise<TaskReportRow[] | null> {
  if (!session.organizationId || !hasGrant(session, "crm.tasks", "read")) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from >= to) return null;
  return withTenant(session, async () => {
    const scope = (await taskScope(session)) ?? sql`true`;
    const today = await reportingDate();
    const rows = await currentDb().execute<{ employee_id: string | null; name: string | null; due: number; on_time: number; late: number; open_overdue: number; no_due: number; median_hours: string | null }>(sql`
      with zone as (select coalesce(reporting_timezone, 'UTC') as tz from organizations where id = app_current_org()),
      scoped as (
        select tasks.* from tasks left join leads on leads.id = tasks.lead_id
        where tasks.archived_at is null and tasks.status <> 'cancelled' and ${scope}
      )
      select t.assigned_employee_id as employee_id, e.display_name as name,
        count(*) filter (where t.due_on >= ${from}::date and t.due_on < ${to}::date)::int as due,
        count(*) filter (where t.due_on >= ${from}::date and t.due_on < ${to}::date and t.status = 'done'
          and (t.completed_at at time zone (select tz from zone))::date <= t.due_on)::int as on_time,
        count(*) filter (where t.due_on >= ${from}::date and t.due_on < ${to}::date and t.status = 'done'
          and (t.completed_at at time zone (select tz from zone))::date > t.due_on)::int as late,
        count(*) filter (where t.status in ('open', 'in_progress') and t.due_on < ${today}::date
          and t.due_on >= ${from}::date and t.due_on < ${to}::date)::int as open_overdue,
        count(*) filter (where t.due_on is null and (t.created_at at time zone (select tz from zone))::date >= ${from}::date
          and (t.created_at at time zone (select tz from zone))::date < ${to}::date)::int as no_due,
        (percentile_cont(0.5) within group (order by extract(epoch from (t.completed_at - t.created_at)) / 3600)
          filter (where t.status = 'done' and (t.completed_at at time zone (select tz from zone))::date >= ${from}::date
            and (t.completed_at at time zone (select tz from zone))::date < ${to}::date))::numeric(12, 2)::text as median_hours
      from scoped t left join employees e on e.id = t.assigned_employee_id
      group by t.assigned_employee_id, e.display_name
      order by e.display_name nulls last`);
    return rows
      .filter((row) => row.due || row.no_due || row.median_hours != null)
      .map((row) => ({
        employeeId: row.employee_id,
        name: row.name ?? "Unassigned",
        due: row.due,
        onTime: row.on_time,
        late: row.late,
        openOverdue: row.open_overdue,
        noDueDate: row.no_due,
        onTimeRate: row.due ? new Decimal(row.on_time).times(100).dividedBy(row.due).toFixed(2) : null,
        medianCycleHours: row.median_hours,
      }));
  });
}
