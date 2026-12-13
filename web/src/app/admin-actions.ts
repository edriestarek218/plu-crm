"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { addMemberRole, assignPlacement, assignRole, cloneRole, createCustomRole, createMember, createTeam, endMemberSessions, removeMemberRole, resetMemberAccess, setMemberActive, updateMemberProfile, updateRoleGrants } from "@/server/admin/directory";
import { enqueueJob } from "@/server/jobs/queue";
import { hasGrant } from "@/server/access";
import { generateTemporaryPassword } from "@/server/ops/passwords";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function createMemberAction(_prev: { error?: string; temporaryPassword?: string } | null, formData: FormData) {
  const session = await requireUser();
  const result = await createMember(session, {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
    roleCode: String(formData.get("roleCode") ?? ""),
  });
  if (!result.ok) return { error: result.error };
  return { temporaryPassword: result.temporaryPassword };
}

export async function generatePasswordAction() {
  const session = await requireUser();
  if (!hasGrant(session, "organization.users", "write")) return "";
  return generateTemporaryPassword();
}

export async function resetAccessAction(userId: string) {
  const session = await requireUser();
  return resetMemberAccess(session, userId);
}

export async function createTeamAction(formData: FormData) {
  const session = await requireUser();
  const result = await createTeam(session, String(formData.get("name") ?? ""));
  if (!result.ok) redirect(`/admin/access?error=${encodeURIComponent(result.error)}`);
  redirect("/admin/access?saved=1");
}

export async function enqueueJobAction(formData: FormData) {
  const session = await requireUser();
  const result = await enqueueJob(session, String(formData.get("jobType") ?? ""), crypto.randomUUID());
  if (!result.ok) redirect(`/admin/operations?error=${encodeURIComponent(result.error)}`);
  redirect("/admin/operations?saved=1");
}

export async function setMemberActiveAction(formData: FormData) {
  const session = await requireUser();
  const result = await setMemberActive(session, String(formData.get("userId") ?? ""), formData.get("active") === "yes");
  if (!result.ok) redirect(`/admin/access?error=${encodeURIComponent(result.error)}`);
  redirect("/admin/access?saved=1");
}

export async function assignRoleAction(formData: FormData) {
  const session = await requireUser();
  const result = await assignRole(session, String(formData.get("userId") ?? ""), String(formData.get("roleCode") ?? ""));
  back(result);
}

function back(result: { ok: boolean; error?: string }, extra = "") {
  if (!result.ok) redirect(`/admin/access?error=${encodeURIComponent(result.error ?? "Forbidden")}`);
  redirect(`/admin/access?saved=1${extra}`);
}

export async function addRoleAction(formData: FormData) {
  back(await addMemberRole(await requireUser(), String(formData.get("userId") ?? ""), String(formData.get("roleCode") ?? "")));
}

export async function removeRoleAction(formData: FormData) {
  back(await removeMemberRole(await requireUser(), String(formData.get("userId") ?? ""), String(formData.get("roleCode") ?? "")));
}

export async function updateProfileAction(formData: FormData) {
  back(await updateMemberProfile(await requireUser(), String(formData.get("userId") ?? ""), {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
  }));
}

export async function cloneRoleAction(formData: FormData) {
  back(await cloneRole(await requireUser(), String(formData.get("roleId") ?? ""), String(formData.get("label") ?? "")));
}

export async function updateRoleGrantsAction(formData: FormData) {
  const result = await updateRoleGrants(await requireUser(), String(formData.get("roleId") ?? ""), formData.getAll("grant").map(String));
  back(result, result.ok ? `&affected=${result.affectedUsers}` : "");
}

export async function createRoleAction(formData: FormData) {
  const session = await requireUser();
  const result = await createCustomRole(session, {
    label: String(formData.get("label") ?? ""),
    grants: formData.getAll("grant").map((value) => String(value)),
  });
  if (!result.ok) redirect(`/admin/access?error=${encodeURIComponent(result.error)}`);
  redirect("/admin/access?saved=1");
}

export async function placementAction(data:FormData) {
  const result=await assignPlacement(await requireUser(),String(data.get("userId")),String(data.get("department")||""),String(data.get("team")||""),String(data.get("manager")||""));
  if (!result.ok) redirect("/admin/access?error="+encodeURIComponent(result.error));
  redirect("/admin/access?saved=1");
}
export async function revokeMemberSessionsAction(data:FormData) {
  const result=await endMemberSessions(await requireUser(),String(data.get("userId")));
  if (!result.ok) redirect("/admin/access?error="+encodeURIComponent(result.error));
  redirect("/admin/access?saved=1");
}
