import { and, asc, eq } from "drizzle-orm";
import type { Session } from "./access";
import { savedViews } from "./db/schema";
import { currentDb, withTenant } from "./tenant";

export type TableViewState = {
  sorting?: Array<{ id: string; desc: boolean }>;
  columnFilters?: Array<{ id: string; value: string }>;
  globalFilter?: string;
  columnVisibility?: Record<string, boolean>;
  columnOrder?: string[];
  columnPinning?: { left?: string[]; right?: string[] };
  columnSizing?: Record<string, number>;
  pageSize?: number;
};

const KEY = /^[a-z0-9._-]{2,60}$/;

/** Saved table layouts are personal. They store layout only; the page still decides which rows and columns a user may see. */
export async function listTableViews(session: Session, viewKey: string) {
  if (!session.organizationId || !KEY.test(viewKey)) return [];
  return withTenant(session, async () => {
    const rows = await currentDb().select().from(savedViews)
      .where(and(eq(savedViews.userId, session.userId), eq(savedViews.datasetKey, `table:${viewKey}`)))
      .orderBy(asc(savedViews.name));
    return rows.map((row) => ({ id: row.id, name: row.name, state: parse(row.filters.state) }));
  });
}

function parse(value: string | undefined): TableViewState {
  if (!value) return {};
  try {
    const state = JSON.parse(value) as TableViewState;
    return typeof state === "object" && state ? state : {};
  } catch {
    return {};
  }
}

export async function saveTableView(session: Session, input: { viewKey: string; name: string; state: string }) {
  const name = input.name.trim().slice(0, 60);
  if (!session.organizationId || !KEY.test(input.viewKey)) return { ok: false as const, error: "Forbidden" };
  if (!name) return { ok: false as const, error: "Name the view." };
  if (input.state.length > 20_000) return { ok: false as const, error: "This view is too large to save." };
  const state = parse(input.state);
  return withTenant(session, async () => {
    const datasetKey = `table:${input.viewKey}`;
    const [existing] = await currentDb().select().from(savedViews)
      .where(and(eq(savedViews.userId, session.userId), eq(savedViews.datasetKey, datasetKey), eq(savedViews.name, name))).limit(1);
    const values = { filters: { state: JSON.stringify(state) }, columnKeys: state.columnOrder ?? [], updatedAt: new Date() };
    if (existing) await currentDb().update(savedViews).set(values).where(eq(savedViews.id, existing.id));
    else await currentDb().insert(savedViews).values({ userId: session.userId, datasetKey, name, ...values });
    return { ok: true as const };
  });
}

export async function deleteTableView(session: Session, input: { viewKey: string; id: string }) {
  if (!session.organizationId || !KEY.test(input.viewKey)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    await currentDb().delete(savedViews).where(and(eq(savedViews.id, input.id), eq(savedViews.userId, session.userId), eq(savedViews.datasetKey, `table:${input.viewKey}`)));
    return { ok: true as const };
  });
}
