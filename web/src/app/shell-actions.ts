"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { markNotificationRead } from "@/server/crm/inbox";
import { workspaceChoices } from "@/server/navigation";
import { globalSearch, type SearchHit } from "@/server/search";

function localPath(value: FormDataEntryValue | null) {
  const path = String(value ?? "/");
  return path.startsWith("/") && !path.startsWith("//") ? path : "/";
}

export async function globalSearchAction(query: string): Promise<SearchHit[]> {
  const session = await getSession();
  if (!session) return [];
  return globalSearch(session, query);
}

/** Stores a navigation focus. It only filters links the user can already see. */
export async function setWorkspaceAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const workspace = String(formData.get("workspace") ?? "");
  const jar = await cookies();
  if (workspace && workspaceChoices(session.roles).includes(workspace)) jar.set("plu_workspace", workspace, { path: "/", sameSite: "lax" });
  else jar.delete("plu_workspace");
  redirect(localPath(formData.get("return")));
}

export async function markNotificationReadShellAction(id: string) {
  const session = await getSession();
  if (!session) return { ok: false as const };
  await markNotificationRead(session, id);
  return { ok: true as const };
}
