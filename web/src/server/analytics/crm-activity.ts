import { and, desc, eq, gte, lt, sql, type SQL } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { customerVisibility } from "../crm/customers";
import { leadVisible } from "../crm/leads";
import { customers, departments, employees, leads, organizations } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { RANGE_KEYS, comparisonRange, reportingRange, zonedTimeToUtc, type Range } from "./periods";

export type ActivityFilters = {range?:string; from?:string; to?:string; department?:string; employee?:string};
const uuid = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
export const isUuid = (value?: string) => Boolean(value && uuid.test(value));
function calendarDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? date : null;
}

/** Period presets offered on the dashboard and supervision page. "custom" uses `from` and `to`. */
export const PERIOD_PRESETS: { key: string; label: string }[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "this_week", label: "This week" },
  { key: "last_week", label: "Last week" },
  { key: "last_7_days", label: "Last 7 days" },
  { key: "this_month", label: "This month" },
  { key: "last_month", label: "Last month" },
  { key: "last_30_days", label: "Last 30 days" },
  { key: "this_quarter", label: "This quarter" },
  { key: "last_quarter", label: "Last quarter" },
  { key: "this_year", label: "This year" },
  { key: "last_year", label: "Last year" },
  { key: "custom", label: "Custom dates" },
];

/**
 * Resolves the requested period and its comparison window in the organization timezone.
 * An unknown key falls back to the last 30 days instead of silently showing today.
 */
export function activityRange(filters: ActivityFilters, zone: string): { key: string; current: Range; previous: Range; error: string } {
  const requested = filters.range || "last_30_days";
  const key = requested === "custom" || RANGE_KEYS.includes(requested as never) ? requested : "last_30_days";
  let current = reportingRange(key, zone);
  let error = "";
  if (key === "custom") {
    const start = calendarDate(filters.from), end = calendarDate(filters.to);
    if (start && end && end >= start && end.getTime() - start.getTime() <= 366 * 86400000) {
      const midnight = (date: Date, offset: number) => zonedTimeToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate() + offset, 0, zone);
      current = { start: midnight(start, 0), end: midnight(end, 1), label: "Custom dates" };
    } else error = "Choose a valid date range of up to one year.";
  }
  return { key, current, previous: comparisonRange(key, current, zone), error };
}

export async function reportingZone(session: Session) {
  const [org] = await currentDb().select({ zone: organizations.reportingTimezone }).from(organizations).where(eq(organizations.id, session.organizationId!)).limit(1);
  return org?.zone || "UTC";
}

export async function crmActivity(session:Session, filters:ActivityFilters) {
  if (!session.organizationId || !["crm.customers","crm.leads"].some(resource=>hasGrant(session,resource,"read"))) return null;
  return withTenant(session,async ()=>{
    const db=currentDb();
    const zone=await reportingZone(session);
    const {key,current,previous,error}=activityRange(filters,zone);
    const canFilter=["crm.customers","crm.leads"].some(resource=>hasGrant(session,resource,"tenant"));
    async function read(table:typeof customers|typeof leads, visible:SQL|undefined, label:string,href:string) {
      const scope=and(visible ? sql`(${visible})` : undefined,
        canFilter && filters.department && uuid.test(filters.department)?eq(table.departmentId,filters.department):undefined,
        canFilter && filters.employee && uuid.test(filters.employee)?eq(table.assignedEmployeeId,filters.employee):undefined);
      const day=sql<string>`to_char(timezone(${zone},${table.createdAt}),'YYYY-MM-DD')`;
      const period=sql<boolean>`${table.createdAt} >= ${current.start.toISOString()}::timestamptz`;
      const rows=await db.select({day,current:period,count:sql<number>`count(*)::int`}).from(table)
        .where(and(scope,gte(table.createdAt,previous.start),lt(table.createdAt,current.end))).groupBy(sql`1`,sql`2`).orderBy(sql`1`);
      const recent=await db.select({id:table.id,name:table===customers?customers.displayName:leads.title,at:table.createdAt}).from(table)
        .where(and(scope,gte(table.createdAt,current.start),lt(table.createdAt,current.end))).orderBy(desc(table.createdAt)).limit(4);
      return {label,href,points:rows.filter(r=>r.current),value:rows.reduce((n,r)=>n+(r.current?r.count:0),0),previous:rows.reduce((n,r)=>n+(r.current?0:r.count),0),recent};
    }
    const cards=[];
    if(!error && hasGrant(session,"crm.customers","read")) cards.push(await read(customers,await customerVisibility(session),"New customers","/crm/customers"));
    if(!error && hasGrant(session,"crm.leads","read")) cards.push(await read(leads,await leadVisible(session),"New leads","/crm/leads"));
    return {cards,zone,key,current,previous,error,canFilter,departments:canFilter?await db.select({id:departments.id,name:departments.name}).from(departments).orderBy(departments.name):[],employees:canFilter?await db.select({id:employees.id,name:employees.displayName}).from(employees).orderBy(employees.displayName):[]};
  });
}
