"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { updateOwnerPayrollEntry } from "@/server/payroll/service";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function updateOwnerPayrollAction(formData: FormData) {
  const session = await requireUser();
  const result = await updateOwnerPayrollEntry(session, {
    id: String(formData.get("id") ?? ""),
    expectedVersion: Number(formData.get("expectedVersion") ?? ""),
    salaryPayable: String(formData.get("salaryPayable") ?? ""),
    approvedAdditions: String(formData.get("approvedAdditions") ?? ""),
    approvedDeductions: String(formData.get("approvedDeductions") ?? ""),
    salesVariablePay: String(formData.get("salesVariablePay") ?? ""),
    backendBonus: String(formData.get("backendBonus") ?? ""),
    monthLocked: String(formData.get("monthLocked") ?? ""),
    incentiveVerified: String(formData.get("incentiveVerified") ?? ""),
    transferDate: String(formData.get("transferDate") ?? ""),
    transferReference: String(formData.get("transferReference") ?? ""),
    notes: String(formData.get("notes") ?? ""),
  });
  if (!result.ok) redirect(`/owner/payroll?error=${encodeURIComponent(result.error)}`);
  redirect("/owner/payroll?saved=1");
}
