import Decimal from "decimal.js";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { auditEvents, departments, employees, kpiEvents, kpiItems, kpiSets, kpiSnapshots, roles, userRoles } from "../db/schema";
import { CONFLICT, noteChange } from "../ops/changes";
import { currentDb, withTenant } from "../tenant";
import { DRAFT_KPI_SETS } from "./draft-sets";
import { METRICS, measure, operationsCap, type MetricContext } from "./metrics";
import { scoreCard } from "./scoring";

export const KPI_STATUSES = ["draft", "in_review", "approved", "active", "retired"] as const;

/** Allowed transitions and the grant each one needs. Approval and activation are separate from drafting. */
const TRANSITIONS: Record<string, { from: string[]; grant: "write" | "approve" }> = {
  in_review: { from: ["draft"], grant: "write" },
  draft: { from: ["in_review"], grant: "approve" },
  approved: { from: ["in_review"], grant: "approve" },
  active: { from: ["approved"], grant: "approve" },
  retired: { from: ["active", "approved"], grant: "approve" },
};

const ROLE_PRIORITY = ["sales_manager", "operations_manager", "operations_member", "sales", "manager", "employee"];

function today() {
  return new Date().toISOString().slice(0, 10);
}

async function audit(session: Session, action: string, entityId: string, before: unknown, after: unknown) {
  await currentDb().insert(auditEvents).values({ actorId: session.userId, action, entity: "kpi_set", entityId, before: before ?? null, after: after ?? null });
}

export async function listKpiSets(session: Session) {
  if (!session.organizationId || !hasGrant(session, "performance.kpis", "read")) return null;
  return withTenant(session, async () => {
    const sets = await currentDb().select().from(kpiSets).orderBy(asc(kpiSets.code), desc(kpiSets.version));
    const weights = await currentDb().select({ setId: kpiItems.setId, total: sql<string>`sum(${kpiItems.weight})::text`, items: sql<number>`count(*)::int`, measurable: sql<number>`(count(*) filter (where ${kpiItems.metricKey} is not null))::int` })
      .from(kpiItems).groupBy(kpiItems.setId);
    const byId = new Map(weights.map((row) => [row.setId, row]));
    return sets.map((set) => ({ ...set, totalWeight: byId.get(set.id)?.total ?? "0", items: byId.get(set.id)?.items ?? 0, measurable: byId.get(set.id)?.measurable ?? 0 }));
  });
}

export async function getKpiSet(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "performance.kpis", "read")) return null;
  return withTenant(session, async () => {
    const [set] = await currentDb().select().from(kpiSets).where(eq(kpiSets.id, id)).limit(1);
    if (!set) return null;
    const items = await currentDb().select().from(kpiItems).where(eq(kpiItems.setId, id)).orderBy(asc(kpiItems.sortOrder));
    const events = await currentDb().select().from(kpiEvents).where(eq(kpiEvents.setId, id)).orderBy(desc(kpiEvents.createdAt));
    const versions = await currentDb().select({ id: kpiSets.id, version: kpiSets.version, status: kpiSets.status }).from(kpiSets).where(eq(kpiSets.code, set.code)).orderBy(desc(kpiSets.version));
    return { set, items, events, versions };
  });
}

/** Loads the discussion-draft KPI sets as drafts. Existing codes are left untouched. */
export async function loadDraftKpiSets(session: Session) {
  if (!session.organizationId || !hasGrant(session, "performance.kpis", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    let created = 0;
    for (const draft of DRAFT_KPI_SETS) {
      const [existing] = await currentDb().select({ id: kpiSets.id }).from(kpiSets).where(eq(kpiSets.code, draft.code)).limit(1);
      if (existing) continue;
      const [set] = await currentDb().insert(kpiSets).values({
        code: draft.code, name: draft.name, roleCode: draft.roleCode, sourceRef: draft.sourceRef, notes: draft.notes, version: 1, status: "draft", createdBy: session.userId,
      }).returning();
      await currentDb().insert(kpiItems).values(draft.items.map(([key, label, weight, metricKey], index) => ({
        setId: set.id, key, label, weight: String(weight), metricKey, targetValue: null, targetUnit: metricKey ? METRICS[metricKey]?.unit ?? "percent" : "percent", sourceRef: draft.sourceRef, sortOrder: (index + 1) * 10,
      })));
      await currentDb().insert(kpiEvents).values({ setId: set.id, actorId: session.userId, fromStatus: "", toStatus: "draft", note: "Loaded from the management discussion draft." });
      await audit(session, "kpi.draft_loaded", set.id, null, { code: set.code, version: 1 });
      created += 1;
    }
    return { ok: true as const, created };
  });
}

export async function updateKpiItem(session: Session, input: { setId: string; itemId: string; label?: string; weight?: string; targetValue?: string; metricKey?: string }) {
  if (!session.organizationId || !hasGrant(session, "performance.kpis", "write")) return { ok: false as const, error: "Forbidden" };
  const weight = input.weight?.trim();
  const target = input.targetValue?.trim();
  if (weight !== undefined && !/^\d+(\.\d+)?$/.test(weight)) return { ok: false as const, error: "Weight must be a number between 0 and 100." };
  if (weight !== undefined && new Decimal(weight).gt(100)) return { ok: false as const, error: "Weight must be a number between 0 and 100." };
  if (target && !/^\d+(\.\d+)?$/.test(target)) return { ok: false as const, error: "Target must be a positive number, or blank for no target." };
  const metricKey = input.metricKey === undefined ? undefined : input.metricKey.trim() || null;
  if (metricKey && !METRICS[metricKey]) return { ok: false as const, error: "Choose a supported CRM measurement." };
  return withTenant(session, async () => {
    const [set] = await currentDb().select().from(kpiSets).where(eq(kpiSets.id, input.setId)).limit(1);
    if (!set) return { ok: false as const, error: "KPI set not found." };
    if (set.status !== "draft") return { ok: false as const, error: "Only a draft version can be edited. Create a new version to change it." };
    const [before] = await currentDb().select().from(kpiItems).where(and(eq(kpiItems.id, input.itemId), eq(kpiItems.setId, set.id))).limit(1);
    if (!before) return { ok: false as const, error: "KPI item not found." };
    const [after] = await currentDb().update(kpiItems).set({
      ...(input.label?.trim() ? { label: input.label.trim() } : {}),
      ...(weight !== undefined ? { weight } : {}),
      ...(target !== undefined ? { targetValue: target || null } : {}),
      ...(metricKey !== undefined ? { metricKey, targetUnit: metricKey ? METRICS[metricKey].unit : "percent" } : {}),
    }).where(eq(kpiItems.id, before.id)).returning();
    await audit(session, "kpi.item_updated", set.id, before, after);
    return { ok: true as const };
  });
}

export async function transitionKpiSet(session: Session, input: { id: string; to: string; note?: string; expectedVersion: number }) {
  const rule = TRANSITIONS[input.to];
  if (!session.organizationId || !rule || !hasGrant(session, "performance.kpis", rule.grant)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [set] = await currentDb().select().from(kpiSets).where(eq(kpiSets.id, input.id)).limit(1);
    if (!set) return { ok: false as const, error: "KPI set not found." };
    if (!rule.from.includes(set.status)) return { ok: false as const, error: `A ${set.status.replace("_", " ")} set cannot move to ${input.to.replace("_", " ")}.` };
    if (input.to === "in_review") {
      const [weights] = await currentDb().select({ total: sql<string>`coalesce(sum(${kpiItems.weight}), 0)::text` }).from(kpiItems).where(eq(kpiItems.setId, set.id));
      if (!new Decimal(weights?.total ?? "0").eq(100)) return { ok: false as const, error: `Weights add up to ${new Decimal(weights?.total ?? "0").toFixed(2)}%. They must total 100% before review.` };
    }
    if (input.to === "approved" && set.submittedBy === session.userId) return { ok: false as const, error: "The person who submitted a KPI set cannot approve it." };
    if (input.to === "draft" && !input.note?.trim()) return { ok: false as const, error: "Say why the set is returned to draft." };
    const now = new Date();
    if (input.to === "active") {
      await currentDb().update(kpiSets).set({ status: "retired", retiredAt: now, recordVersion: sql`${kpiSets.recordVersion} + 1` })
        .where(and(eq(kpiSets.code, set.code), eq(kpiSets.status, "active"), ne(kpiSets.id, set.id)));
    }
    const [updated] = await currentDb().update(kpiSets).set({
      status: input.to,
      recordVersion: sql`${kpiSets.recordVersion} + 1`,
      ...(input.to === "in_review" ? { submittedBy: session.userId, submittedAt: now } : {}),
      ...(input.to === "approved" ? { approvedBy: session.userId, approvedAt: now } : {}),
      ...(input.to === "active" ? { activatedAt: now } : {}),
      ...(input.to === "retired" ? { retiredAt: now } : {}),
      ...(input.to === "draft" ? { submittedBy: null, submittedAt: null } : {}),
    }).where(and(eq(kpiSets.id, set.id), eq(kpiSets.recordVersion, input.expectedVersion))).returning();
    if (!updated) return { ok: false as const, conflict: true, error: CONFLICT };
    await currentDb().insert(kpiEvents).values({ setId: set.id, actorId: session.userId, fromStatus: set.status, toStatus: input.to, note: input.note?.trim() ?? "" });
    await audit(session, `kpi.${input.to}`, set.id, { status: set.status }, { status: input.to });
    await noteChange("kpi_set", set.id, input.to, updated.recordVersion);
    return { ok: true as const };
  });
}

export async function newKpiVersion(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "performance.kpis", "write")) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [set] = await currentDb().select().from(kpiSets).where(eq(kpiSets.id, id)).limit(1);
    if (!set) return { ok: false as const, error: "KPI set not found." };
    const [openDraft] = await currentDb().select({ id: kpiSets.id }).from(kpiSets).where(and(eq(kpiSets.code, set.code), inArray(kpiSets.status, ["draft", "in_review"]))).limit(1);
    if (openDraft) return { ok: false as const, error: "A draft or in-review version already exists. Finish it first.", id: openDraft.id };
    const [latest] = await currentDb().select({ version: sql<number>`max(${kpiSets.version})::int` }).from(kpiSets).where(eq(kpiSets.code, set.code));
    const [created] = await currentDb().insert(kpiSets).values({
      code: set.code, name: set.name, roleCode: set.roleCode, department: set.department, sourceRef: set.sourceRef, notes: set.notes,
      version: (latest?.version ?? set.version) + 1, status: "draft", createdBy: session.userId,
    }).returning();
    const items = await currentDb().select().from(kpiItems).where(eq(kpiItems.setId, set.id));
    if (items.length) {
      await currentDb().insert(kpiItems).values(items.map((item) => ({
        setId: created.id, key: item.key, label: item.label, weight: item.weight, metricKey: item.metricKey,
        targetValue: item.targetValue, targetUnit: item.targetUnit, sourceRef: item.sourceRef, sortOrder: item.sortOrder,
      })));
    }
    await currentDb().insert(kpiEvents).values({ setId: created.id, actorId: session.userId, fromStatus: "", toStatus: "draft", note: `New version from v${set.version}.` });
    await audit(session, "kpi.new_version", created.id, { from: set.id }, { version: created.version });
    return { ok: true as const, id: created.id };
  });
}

type Scope = "tenant" | "department" | "own";

function scorecardScope(session: Session): Scope {
  if (hasGrant(session, "performance.scorecards", "tenant")) return "tenant";
  if (hasGrant(session, "performance.scorecards", "department")) return "department";
  return "own";
}

async function actor(session: Session) {
  const [row] = await currentDb().select().from(employees).where(eq(employees.userId, session.userId)).limit(1);
  return row ?? null;
}

/** Employees the viewer may see scorecards for. Confidential (owner) records are never listed. */
async function visibleEmployees(session: Session, department?: string) {
  const scope = scorecardScope(session);
  const me = await actor(session);
  const base = currentDb().select({ id: employees.id, name: employees.displayName, userId: employees.userId, departmentId: employees.departmentId, department: departments.name })
    .from(employees).leftJoin(departments, eq(departments.id, employees.departmentId));
  const filters = [eq(employees.confidential, false)];
  if (scope === "own") {
    if (!me) return [];
    filters.push(eq(employees.id, me.id));
  } else if (scope === "department") {
    if (!me?.departmentId) return me ? [{ id: me.id, name: me.displayName, userId: me.userId, departmentId: me.departmentId, department: null }] : [];
    filters.push(eq(employees.departmentId, me.departmentId));
  }
  if (department) filters.push(eq(departments.name, department));
  return base.where(and(...filters)).orderBy(asc(employees.displayName));
}

async function setForRoles(roleCodes: string[], setId?: string) {
  if (setId) {
    const [set] = await currentDb().select().from(kpiSets).where(eq(kpiSets.id, setId)).limit(1);
    return set ?? null;
  }
  const ordered = ROLE_PRIORITY.filter((code) => roleCodes.includes(code));
  for (const roleCode of ordered) {
    const sets = await currentDb().select().from(kpiSets).where(and(eq(kpiSets.roleCode, roleCode), ne(kpiSets.status, "retired"))).orderBy(desc(kpiSets.version));
    const active = sets.find((set) => set.status === "active");
    if (active) return active;
    if (sets[0]) return sets[0];
  }
  return null;
}

async function rolesOfEmployeeUser(userId: string | null) {
  if (!userId) return [];
  const rows = await currentDb().select({ code: roles.code }).from(userRoles).innerJoin(roles, eq(roles.id, userRoles.roleId)).where(eq(userRoles.userId, userId));
  return rows.map((row) => row.code);
}

async function computeScorecard(employee: { id: string; userId: string | null; department: string | null }, period: string, setId?: string) {
  const roleCodes = await rolesOfEmployeeUser(employee.userId);
  const set = await setForRoles(roleCodes, setId);
  if (!set) return { set: null, card: null, measurements: {} as Record<string, unknown> };
  const items = await currentDb().select().from(kpiItems).where(eq(kpiItems.setId, set.id)).orderBy(asc(kpiItems.sortOrder));
  const ctx: MetricContext = { employeeIds: [employee.id], departments: employee.department ? [employee.department] : [], period, today: today() };
  const inputs = [];
  for (const item of items) {
    inputs.push({
      key: item.key, label: item.label, weight: item.weight, metricKey: item.metricKey, targetValue: item.targetValue,
      measurement: item.metricKey ? await measure(item.metricKey, ctx) : null,
    });
  }
  const cap = set.code.startsWith("operations") ? await operationsCap(ctx) : null;
  return { set, card: scoreCard(inputs, { setStatus: set.status, cap }) };
}

export async function teamScorecards(session: Session, input: { period: string; department?: string }) {
  if (!session.organizationId || !hasGrant(session, "performance.scorecards", "read")) return null;
  return withTenant(session, async () => {
    const people = await visibleEmployees(session, input.department);
    const rows = [];
    for (const person of people) {
      const result = await computeScorecard(person, input.period);
      rows.push({ employee: person, set: result.set ? { id: result.set.id, name: result.set.name, version: result.set.version, status: result.set.status } : null, score: result.card?.score ?? null, coverage: result.card?.coverage ?? null, official: result.card?.official ?? false });
    }
    const departmentRows = await currentDb().select({ name: departments.name }).from(departments).orderBy(asc(departments.name));
    return { scope: scorecardScope(session), rows, departments: [...new Set(departmentRows.map((row) => row.name))] };
  });
}

export async function employeeScorecard(session: Session, input: { employeeId?: string; period: string; setId?: string }) {
  if (!session.organizationId || !hasGrant(session, "performance.scorecards", "read")) return null;
  return withTenant(session, async () => {
    const people = await visibleEmployees(session);
    const me = await actor(session);
    const targetId = input.employeeId || me?.id;
    const person = people.find((row) => row.id === targetId);
    if (!person) return { employee: null, set: null, card: null, snapshots: [] };
    const result = await computeScorecard(person, input.period, input.setId);
    const snapshots = await currentDb().select().from(kpiSnapshots).where(eq(kpiSnapshots.employeeId, person.id)).orderBy(desc(kpiSnapshots.recordedAt)).limit(24);
    return { employee: person, set: result.set, card: result.card, snapshots };
  });
}

/** Records the current scorecard as history. Only an active (approved) KPI set produces an official snapshot. */
export async function recordScorecardSnapshot(session: Session, input: { employeeId: string; period: string }) {
  if (!session.organizationId || !hasGrant(session, "performance.scorecards", "write")) return { ok: false as const, error: "Forbidden" };
  if (!/^\d{4}-\d{2}$/.test(input.period)) return { ok: false as const, error: "Choose a period as YYYY-MM." };
  return withTenant(session, async () => {
    const people = await visibleEmployees(session);
    const person = people.find((row) => row.id === input.employeeId);
    if (!person) return { ok: false as const, error: "Forbidden" };
    const me = await actor(session);
    if (me?.id === person.id) return { ok: false as const, error: "A manager records scorecards. You cannot record your own." };
    const result = await computeScorecard(person, input.period);
    if (!result.set || !result.card) return { ok: false as const, error: "No KPI set applies to this person." };
    if (result.set.status !== "active") return { ok: false as const, error: "This KPI set is not active. Draft policies cannot produce official scorecards." };
    const [created] = await currentDb().insert(kpiSnapshots).values({
      setId: result.set.id, setVersion: result.set.version, setStatus: result.set.status, subjectType: "employee", employeeId: person.id, department: person.department ?? "",
      periodLabel: input.period, score: result.card.score, coverage: result.card.coverage, details: result.card.items, recordedBy: session.userId,
    }).returning();
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "kpi.snapshot_recorded", entity: "kpi_snapshot", entityId: created.id, before: null, after: { score: created.score, coverage: created.coverage } });
    return { ok: true as const, id: created.id };
  });
}

export async function reviewScorecardSnapshot(session: Session, input: { id: string; note: string }) {
  if (!session.organizationId || !hasGrant(session, "performance.scorecards", "write")) return { ok: false as const, error: "Forbidden" };
  if (!input.note.trim()) return { ok: false as const, error: "Add a review note." };
  return withTenant(session, async () => {
    const [snapshot] = await currentDb().select().from(kpiSnapshots).where(eq(kpiSnapshots.id, input.id)).limit(1);
    if (!snapshot) return { ok: false as const, error: "Snapshot not found." };
    const people = await visibleEmployees(session);
    if (!people.some((row) => row.id === snapshot.employeeId)) return { ok: false as const, error: "Forbidden" };
    if (snapshot.recordedBy === session.userId) return { ok: false as const, error: "A second person reviews a recorded scorecard." };
    if (snapshot.status === "reviewed") return { ok: false as const, error: "Already reviewed." };
    await currentDb().update(kpiSnapshots).set({ status: "reviewed", reviewedBy: session.userId, reviewedAt: new Date(), reviewNote: input.note.trim() }).where(eq(kpiSnapshots.id, snapshot.id));
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "kpi.snapshot_reviewed", entity: "kpi_snapshot", entityId: snapshot.id, before: { status: snapshot.status }, after: { status: "reviewed" } });
    return { ok: true as const };
  });
}
