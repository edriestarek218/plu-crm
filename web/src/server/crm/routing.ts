import { asc, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { departments, leadRoutingRules } from "../db/schema";
import { currentDb, withTenant } from "../tenant";

export const ROUTING_MODES = ["manual", "round_robin", "least_open"] as const;

/** Active employees in the department who can work leads, ordered by id so rotation is stable. Runs inside withTenant. */
async function candidates(departmentId: string) {
  return currentDb().execute<{ id: string; open: number }>(sql`
    select e.id, (select count(*)::int from leads l where l.assigned_employee_id = e.id and l.status = 'open' and l.archived_at is null) as open
    from employees e
    join users u on u.id = e.user_id and u.active
    where e.department_id = ${departmentId}
      and exists (
        select 1 from user_roles ur
        join permission_grants pg on pg.role_id = ur.role_id and pg.organization_id = app_current_org() and pg.resource = 'crm.leads' and pg.action = 'write'
        where ur.user_id = e.user_id)
    order by e.id`);
}

/**
 * The employee a new, unassigned lead in `departmentId` should go to, or null for manual routing.
 * Locks the rule row so two leads created at once do not both pick the same person. Runs inside withTenant.
 */
export async function pickAssignee(departmentId: string | null | undefined) {
  if (!departmentId) return null;
  const [rule] = await currentDb().select().from(leadRoutingRules).where(eq(leadRoutingRules.departmentId, departmentId)).for("update").limit(1);
  if (!rule || rule.mode === "manual") return null;
  const people = [...await candidates(departmentId)];
  if (!people.length) return null;
  let chosen: string;
  if (rule.mode === "least_open") {
    chosen = people.reduce((best, person) => (person.open < best.open ? person : best)).id;
  } else {
    const index = people.findIndex((person) => person.id === rule.lastEmployeeId);
    chosen = people[(index + 1) % people.length].id;
  }
  await currentDb().update(leadRoutingRules).set({ lastEmployeeId: chosen, updatedAt: new Date() }).where(eq(leadRoutingRules.departmentId, departmentId));
  return chosen;
}

export async function listRoutingRules(session: Session) {
  if (!session.organizationId || !hasGrant(session, "crm.automation", "admin")) return null;
  return withTenant(session, () => currentDb().select({ departmentId: departments.id, department: departments.name, mode: sql<string>`coalesce(${leadRoutingRules.mode}, 'manual')` })
    .from(departments).leftJoin(leadRoutingRules, eq(leadRoutingRules.departmentId, departments.id)).orderBy(asc(departments.name)));
}

export async function saveRoutingRule(session: Session, departmentId: string, mode: string) {
  if (!session.organizationId || !hasGrant(session, "crm.automation", "admin")) return { ok: false as const, error: "Forbidden" };
  if (!ROUTING_MODES.includes(mode as (typeof ROUTING_MODES)[number])) return { ok: false as const, error: "Choose manual, round robin or least open leads." };
  return withTenant(session, async () => {
    const [department] = await currentDb().select({ id: departments.id }).from(departments).where(eq(departments.id, departmentId)).limit(1);
    if (!department) return { ok: false as const, error: "The department was not found." };
    await currentDb().insert(leadRoutingRules).values({ departmentId, mode }).onConflictDoUpdate({
      target: [leadRoutingRules.organizationId, leadRoutingRules.departmentId],
      set: { mode, updatedAt: new Date() },
    });
    return { ok: true as const };
  });
}

