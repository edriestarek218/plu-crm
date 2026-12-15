import Decimal from "decimal.js";
import { and, asc, eq, isNull, ne, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { departments, leads, pipelineStages, pipelines } from "../db/schema";
import { currentDb, withTenant } from "../tenant";

const KEY = /^[a-z0-9_-]{2,40}$/;
const STAGE_KINDS = new Set(["open", "won", "lost"]);

function canAdmin(session: Session) {
  return Boolean(session.organizationId) && hasGrant(session, "crm.pipeline", "admin");
}

/** A probability of 0-100 with up to two decimals, blank for none, or false when invalid. */
export function cleanProbability(value: string | undefined) {
  if (value == null || !value.trim()) return null;
  try {
    const parsed = new Decimal(value.trim());
    return parsed.gte(0) && parsed.lte(100) && parsed.decimalPlaces() <= 2 ? parsed.toFixed(2) : false;
  } catch {
    return false;
  }
}

export async function savePipeline(session: Session, input: { id?: string; key: string; name: string; nameAr?: string; departmentId?: string | null }) {
  if (!canAdmin(session)) return { ok: false as const, error: "Forbidden" };
  const key = input.key.trim().toLowerCase();
  const name = input.name.trim();
  if (!KEY.test(key) || !name) return { ok: false as const, error: "Enter a name and a key of 2 to 40 lowercase letters, digits, - or _." };
  return withTenant(session, async () => {
    const values = { key, name, nameAr: input.nameAr?.trim() ?? "", departmentId: input.departmentId || null };
    if (input.id) {
      const [updated] = await currentDb().update(pipelines).set(values).where(eq(pipelines.id, input.id)).returning({ id: pipelines.id });
      return updated ? { ok: true as const, id: updated.id } : { ok: false as const, error: "The pipeline was not found." };
    }
    const [created] = await currentDb().insert(pipelines).values(values).onConflictDoNothing().returning({ id: pipelines.id });
    return created ? { ok: true as const, id: created.id } : { ok: false as const, error: "A pipeline with that key already exists." };
  });
}

export async function saveStage(session: Session, input: { id?: string; pipelineId: string; key: string; name: string; nameAr?: string; kind: string; probability?: string; sortOrder?: number }) {
  if (!canAdmin(session)) return { ok: false as const, error: "Forbidden" };
  const key = input.key.trim().toLowerCase();
  const name = input.name.trim();
  if (!KEY.test(key) || !name) return { ok: false as const, error: "Enter a name and a key of 2 to 40 lowercase letters, digits, - or _." };
  if (!STAGE_KINDS.has(input.kind)) return { ok: false as const, error: "Choose open, won or lost." };
  const probability = cleanProbability(input.probability);
  if (probability === false) return { ok: false as const, error: "Enter a probability from 0 to 100." };
  return withTenant(session, async () => {
    const [pipeline] = await currentDb().select({ id: pipelines.id }).from(pipelines).where(eq(pipelines.id, input.pipelineId)).limit(1);
    if (!pipeline) return { ok: false as const, error: "The pipeline was not found." };
    const values = { key, name, nameAr: input.nameAr?.trim() ?? "", kind: input.kind, probability };
    if (input.id) {
      const [updated] = await currentDb().update(pipelineStages).set({ ...values, ...(input.sortOrder != null ? { sortOrder: input.sortOrder } : {}) })
        .where(and(eq(pipelineStages.id, input.id), eq(pipelineStages.pipelineId, input.pipelineId))).returning({ id: pipelineStages.id });
      return updated ? { ok: true as const, id: updated.id } : { ok: false as const, error: "The stage was not found." };
    }
    const [{ next }] = await currentDb().select({ next: sql<number>`coalesce(max(${pipelineStages.sortOrder}), -1)::int + 1` }).from(pipelineStages).where(eq(pipelineStages.pipelineId, input.pipelineId));
    const [created] = await currentDb().insert(pipelineStages).values({ ...values, pipelineId: input.pipelineId, sortOrder: input.sortOrder ?? next }).onConflictDoNothing().returning({ id: pipelineStages.id });
    return created ? { ok: true as const, id: created.id } : { ok: false as const, error: "A stage with that key already exists in this pipeline." };
  });
}

/** Sets sort_order to the position of each id in `stageIds`. */
export async function reorderStages(session: Session, pipelineId: string, stageIds: string[]) {
  if (!canAdmin(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    for (const [index, id] of stageIds.entries()) {
      await currentDb().update(pipelineStages).set({ sortOrder: index }).where(and(eq(pipelineStages.id, id), eq(pipelineStages.pipelineId, pipelineId)));
    }
    return { ok: true as const };
  });
}

/** Refused while unarchived leads sit in the stage, or when it is the pipeline's last open stage. */
export async function archiveStage(session: Session, id: string) {
  if (!canAdmin(session)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [stage] = await currentDb().select().from(pipelineStages).where(and(eq(pipelineStages.id, id), isNull(pipelineStages.archivedAt))).limit(1);
    if (!stage) return { ok: false as const, error: "The stage was not found." };
    const [{ n }] = await currentDb().select({ n: sql<number>`count(*)::int` }).from(leads).where(and(eq(leads.stageId, id), isNull(leads.archivedAt)));
    if (n > 0) return { ok: false as const, error: `${n} lead${n === 1 ? "" : "s"} are still in this stage. Move them first.` };
    if (stage.kind === "open") {
      const [{ others }] = await currentDb().select({ others: sql<number>`count(*)::int` }).from(pipelineStages)
        .where(and(eq(pipelineStages.pipelineId, stage.pipelineId), eq(pipelineStages.kind, "open"), isNull(pipelineStages.archivedAt), ne(pipelineStages.id, id)));
      if (others === 0) return { ok: false as const, error: "A pipeline needs at least one open stage." };
    }
    await currentDb().update(pipelineStages).set({ archivedAt: new Date() }).where(eq(pipelineStages.id, id));
    return { ok: true as const };
  });
}

/** Pipelines, the chosen pipeline's active stages with their unarchived lead counts, and departments, for the settings page. */
export async function pipelineSettings(session: Session, pipelineId?: string) {
  if (!canAdmin(session)) return null;
  return withTenant(session, async () => {
    const all = await currentDb().select().from(pipelines).where(isNull(pipelines.archivedAt)).orderBy(asc(pipelines.name));
    const selected = all.find((row) => row.id === pipelineId) ?? all[0] ?? null;
    const stages = selected
      ? await currentDb().select({
          stage: pipelineStages,
          leads: sql<number>`(select count(*)::int from leads l where l.stage_id = ${pipelineStages.id} and l.archived_at is null)`,
        }).from(pipelineStages).where(and(eq(pipelineStages.pipelineId, selected.id), isNull(pipelineStages.archivedAt))).orderBy(asc(pipelineStages.sortOrder))
      : [];
    const teams = await currentDb().select({ id: departments.id, name: departments.name }).from(departments).orderBy(asc(departments.name));
    return { pipelines: all, selected, stages, departments: teams };
  });
}
