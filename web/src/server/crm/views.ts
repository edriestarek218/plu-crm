import { and, eq } from "drizzle-orm";
import type { Session } from "../access";
import { canReadField } from "../columns";
import { datasets, fields, savedViews } from "../db/schema";
import { currentDb, withTenant } from "../tenant";

export async function loadSavedView(session: Session, datasetKey: string, name = "Mine") {
  if (!session.organizationId) return null;
  return withTenant(session, async () => {
    const [view] = await currentDb().select().from(savedViews).where(and(eq(savedViews.userId, session.userId), eq(savedViews.datasetKey, datasetKey), eq(savedViews.name, name))).limit(1);
    if (!view) return null;
    const allowed = await readableKeys(session, datasetKey);
    return { ...view, columnKeys: view.columnKeys.filter((key) => allowed.has(key) || PRESENTATION.has(key)) };
  });
}

export async function saveSavedView(session: Session, input: { datasetKey: string; name?: string; filters: Record<string, string>; columnKeys: string[]; viewMode?: string }) {
  if (!session.organizationId) return { ok: false as const, error: "Forbidden" };
  const name = input.name?.trim() || "Mine";
  return withTenant(session, async () => {
    const allowed = await readableKeys(session, input.datasetKey);
    const columnKeys = input.columnKeys.filter((key) => allowed.has(key) || PRESENTATION.has(key));
    const [existing] = await currentDb().select().from(savedViews).where(and(eq(savedViews.userId, session.userId), eq(savedViews.datasetKey, input.datasetKey), eq(savedViews.name, name))).limit(1);
    if (existing) {
      await currentDb().update(savedViews).set({ filters: input.filters, columnKeys, viewMode: input.viewMode === "board" ? "board" : "list", updatedAt: new Date() }).where(eq(savedViews.id, existing.id));
    } else {
      await currentDb().insert(savedViews).values({ userId: session.userId, datasetKey: input.datasetKey, name, filters: input.filters, columnKeys, viewMode: input.viewMode === "board" ? "board" : "list" });
    }
    return { ok: true as const };
  });
}

const PRESENTATION = new Set(["business_number", "title", "customer", "stage", "status", "source", "priority", "estimated_value", "subject", "ticket_number"]);

async function readableKeys(session: Session, datasetKey: string) {
  const [dataset] = await currentDb().select().from(datasets).where(eq(datasets.key, datasetKey)).limit(1);
  const keys = new Set<string>();
  if (!dataset) return keys;
  const catalog = await currentDb().select().from(fields).where(eq(fields.datasetId, dataset.id));
  for (const field of catalog) {
    if (!field.archived && !field.hidden && await canReadField(session, field.id)) keys.add(field.key);
  }
  return keys;
}
