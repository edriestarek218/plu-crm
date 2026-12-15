"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { queueBackup } from "@/server/admin/backups";
import { saveBranding } from "@/server/admin/branding";
import { revokeSession } from "@/server/admin/security";
import { getSession } from "@/server/auth";
import { createFolder, deleteFile, setFolderGrant } from "@/server/files";
import { retryFailedOutbox } from "@/server/integration/outbox-delivery";
import { createToken, revokeToken } from "@/server/integration/tokens";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "");
}

function back(path: string, result: { ok: boolean; error?: string }) {
  const join = path.includes("?") ? "&" : "?";
  redirect(result.ok ? `${path}${join}saved=1` : `${path}${join}error=${encodeURIComponent(result.error ?? "Not saved.")}`);
}

export async function revokeSessionAction(formData: FormData) {
  const session = await requireUser();
  back("/admin/security/sessions", await revokeSession(session, text(formData, "id")));
}

export async function saveBrandingAction(formData: FormData) {
  const session = await requireUser();
  const logo = formData.get("logo");
  back("/settings/organization", await saveBranding(session, {
    productName: text(formData, "productName"),
    primaryColor: text(formData, "primaryColor"),
    accentColor: text(formData, "accentColor"),
    logo: logo instanceof File ? logo : null,
    removeLogo: formData.get("removeLogo") === "on",
  }));
}

export async function createFolderAction(formData: FormData) {
  const session = await requireUser();
  const result = await createFolder(session, text(formData, "name"));
  back(result.ok ? `/files/${result.id}` : "/files", result);
}

export async function setFolderGrantAction(formData: FormData) {
  const session = await requireUser();
  const folderId = text(formData, "folderId");
  back(`/files/${folderId}`, await setFolderGrant(session, folderId, text(formData, "roleId"), text(formData, "access")));
}

export async function deleteFileAction(formData: FormData) {
  const session = await requireUser();
  const result = await deleteFile(session, text(formData, "id"));
  back(result.ok ? `/files/${result.folderId}` : "/files", result);
}

export async function queueBackupAction() {
  const session = await requireUser();
  back("/admin/backups", await queueBackup(session));
}

/** Returns the new token to the form once; it is never stored or put in a URL. */
export async function createTokenAction(_previous: unknown, formData: FormData) {
  const session = await requireUser();
  const result = await createToken(session, { name: text(formData, "name"), scopes: formData.getAll("scopes").map(String) });
  if (result.ok) revalidatePath("/admin/integrations");
  return result.ok ? { token: result.token } : { error: result.error };
}

export async function revokeTokenAction(formData: FormData) {
  const session = await requireUser();
  back("/admin/integrations", await revokeToken(session, text(formData, "id")));
}

export async function retryOutboxAction() {
  const session = await requireUser();
  back("/admin/integrations", await retryFailedOutbox(session));
}
