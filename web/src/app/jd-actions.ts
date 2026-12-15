"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { answerCommissionQuery, closeCommissionQuery, raiseCommissionQuery, withdrawCommissionQuery } from "@/server/compensation/queries";
import { submitDailyUpdate } from "@/server/daily-updates";
import {
  answerChecklistItem,
  completeChecklistRun,
  decideTechnicalApproval,
  recordMaterial,
  requestTechnicalApproval,
  reviewHandoverForm,
  saveChecklistItem,
  saveCompetency,
  saveHandoverForm,
  setApprovalAlternate,
  setOwnCompetencyStatus,
  signOffCompetency,
  startChecklistRun,
  submitHandoverForm,
  verifyMaterial,
} from "@/server/operations/jd";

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

const HANDOVER_FIELDS = ["department", "leadId", "externalOrderRefId", "customerId", "orderNumber", "service", "specification", "quantity", "scheduledAt", "location", "approvedPrice", "approvedDiscount", "paymentStatus", "specialRequirements"] as const;

export async function saveHandoverFormAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  const input = Object.fromEntries(HANDOVER_FIELDS.map((key) => [key, text(formData, key)]));
  const result = await saveHandoverForm(session, { ...input, id: id || undefined, expectedVersion: id ? Number(text(formData, "expectedVersion")) : undefined });
  back(result.ok ? `/sales/handover/${result.id}` : id ? `/sales/handover/${id}` : "/sales/handover", result);
}

export async function submitHandoverFormAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  back(`/sales/handover/${id}`, await submitHandoverForm(session, id, Number(text(formData, "expectedVersion"))));
}

export async function reviewHandoverFormAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  const decision = text(formData, "decision") === "accept" ? "accept" : "return";
  back(`/sales/handover/${id}`, await reviewHandoverForm(session, id, decision, text(formData, "gaps").split("\n"), Number(text(formData, "expectedVersion"))));
}

export async function requestApprovalAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "handoverId");
  back(`/sales/handover/${id}`, await requestTechnicalApproval(session, id, text(formData, "departmentId")));
}

export async function decideApprovalAction(formData: FormData) {
  const session = await requireUser();
  const decision = text(formData, "decision") === "approved" ? "approved" : "rejected";
  back(text(formData, "returnTo") || "/operations/quality", await decideTechnicalApproval(session, text(formData, "id"), decision, text(formData, "note"), Number(text(formData, "expectedVersion"))));
}

export async function setAlternateAction(formData: FormData) {
  const session = await requireUser();
  back("/operations/quality", await setApprovalAlternate(session, text(formData, "departmentId"), text(formData, "employeeId")));
}

export async function saveChecklistItemAction(formData: FormData) {
  const session = await requireUser();
  back("/operations/quality", await saveChecklistItem(session, {
    templateId: text(formData, "templateId"),
    id: text(formData, "id") || undefined,
    label: text(formData, "label"),
    required: formData.get("required") === "on",
    active: formData.get("active") === "on",
    sortOrder: Number(text(formData, "sortOrder")) || 0,
  }));
}

export async function startChecklistAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "handoverId");
  back(`/sales/handover/${id}`, await startChecklistRun(session, id, text(formData, "kind")));
}

export async function answerChecklistAction(formData: FormData) {
  const session = await requireUser();
  back(`/sales/handover/${text(formData, "handoverId")}`, await answerChecklistItem(session, text(formData, "itemId"), text(formData, "answer"), text(formData, "note")));
}

export async function completeChecklistAction(formData: FormData) {
  const session = await requireUser();
  back(`/sales/handover/${text(formData, "handoverId")}`, await completeChecklistRun(session, text(formData, "runId")));
}

export async function recordMaterialAction(formData: FormData) {
  const session = await requireUser();
  back("/operations/materials", await recordMaterial(session, {
    entryType: text(formData, "entryType"),
    item: text(formData, "item"),
    quantity: text(formData, "quantity"),
    unit: text(formData, "unit"),
    cost: text(formData, "cost"),
    departmentId: text(formData, "departmentId"),
    occurredOn: text(formData, "occurredOn"),
    reason: text(formData, "reason"),
    handoverId: text(formData, "handoverId"),
  }));
}

export async function verifyMaterialAction(formData: FormData) {
  const session = await requireUser();
  const decision = text(formData, "decision") === "verified" ? "verified" : "rejected";
  back(`/operations/materials?month=${encodeURIComponent(text(formData, "month"))}`, await verifyMaterial(session, text(formData, "id"), decision, text(formData, "note"), Number(text(formData, "expectedVersion"))));
}

export async function saveCompetencyAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  back("/operations/training", await saveCompetency(session, {
    id: id || undefined,
    employeeId: text(formData, "employeeId"),
    competency: text(formData, "competency"),
    level: text(formData, "level"),
    targetOn: text(formData, "targetOn"),
    status: text(formData, "status"),
    notes: text(formData, "notes"),
    expectedVersion: id ? Number(text(formData, "expectedVersion")) : undefined,
  }));
}

export async function ownCompetencyStatusAction(formData: FormData) {
  const session = await requireUser();
  back("/operations/training", await setOwnCompetencyStatus(session, text(formData, "id"), text(formData, "status")));
}

export async function signOffCompetencyAction(formData: FormData) {
  const session = await requireUser();
  back("/operations/training", await signOffCompetency(session, text(formData, "id"), Number(text(formData, "expectedVersion"))));
}

export async function submitDailyUpdateAction(formData: FormData) {
  const session = await requireUser();
  back("/daily-update", await submitDailyUpdate(session, { done: text(formData, "done"), blockers: text(formData, "blockers"), plan: text(formData, "plan") }));
}

export async function raiseCommissionQueryAction(formData: FormData) {
  const session = await requireUser();
  const period = text(formData, "period");
  back(`/me/commission?period=${encodeURIComponent(period)}`, await raiseCommissionQuery(session, { period, line: text(formData, "line"), reason: text(formData, "reason") }));
}

export async function withdrawCommissionQueryAction(formData: FormData) {
  const session = await requireUser();
  back("/me/commission", await withdrawCommissionQuery(session, text(formData, "id")));
}

export async function answerCommissionQueryAction(formData: FormData) {
  const session = await requireUser();
  back("/sales/commission", await answerCommissionQuery(session, text(formData, "id"), text(formData, "answer"), Number(text(formData, "expectedVersion"))));
}

export async function closeCommissionQueryAction(formData: FormData) {
  const session = await requireUser();
  const outcome = text(formData, "outcome") === "resolved" ? "resolved" : "rejected";
  back("/sales/commission", await closeCommissionQuery(session, text(formData, "id"), outcome, text(formData, "note"), Number(text(formData, "expectedVersion"))));
}
