"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { assignRole, createCustomRole, createMember, setMemberActive } from "@/server/admin/directory";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function createMemberAction(formData: FormData) {
  const session = await requireUser();
  const result = await createMember(session, {
    name: String(formData.get("name") ?? ""),
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
    roleCode: String(formData.get("roleCode") ?? ""),
  });
  if (!result.ok) redirect(`/admin/access?error=${encodeURIComponent(result.error)}`);
  redirect("/admin/access?saved=1");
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
