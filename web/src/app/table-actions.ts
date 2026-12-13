"use server";

import { getSession } from "@/server/auth";
import { deleteTableView, listTableViews, saveTableView } from "@/server/table-views";

export async function saveTableViewAction(viewKey: string, name: string, state: string) {
  const session = await getSession();
  if (!session) return { ok: false as const, error: "Sign in again.", views: [] };
  const result = await saveTableView(session, { viewKey, name, state });
  return { ...result, views: await listTableViews(session, viewKey) };
}

export async function deleteTableViewAction(viewKey: string, id: string) {
  const session = await getSession();
  if (!session) return { ok: false as const, error: "Sign in again.", views: [] };
  const result = await deleteTableView(session, { viewKey, id });
  return { ...result, views: await listTableViews(session, viewKey) };
}
