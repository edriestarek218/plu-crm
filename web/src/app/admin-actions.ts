"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { endMemberSessions, assignPlacement, assignRole, createCustomRole, createMember, createTeam, resetMemberAccess, setMemberActive } from "@/server/admin/directory";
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
  if (!result.ok) redirect(`/admin/access?error=${encodeURIComponent(result.error)}`);
  redirect("/admin/access?saved=1");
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
  const result=await assignPlacement(await requireUser(),String(data.get("userId")),String(data.get("department")||""),String(data.get("team")||""));
  if (!result.ok) redirect("/admin/access?error="+encodeURIComponent(result.error));
  redirect("/admin/access?saved=1");
}
export async function revokeMemberSessionsAction(data:FormData) {
  const result=await endMemberSessions(await requireUser(),String(data.get("userId")));
  if (!result.ok) redirect("/admin/access?error="+encodeURIComponent(result.error));
  redirect("/admin/access?saved=1");
}
