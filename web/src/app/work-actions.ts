"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { saveStageAutomation } from "@/server/crm/automation";
import { saveRoutingRule } from "@/server/crm/routing";
import { addChecklistItem, setTaskStatus, toggleChecklistItem, updateTask } from "@/server/crm/work";
import { decideRequest, submitRequest, withdrawRequest } from "@/server/requests";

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

export async function updateTaskAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  back(`/crm/tasks/${id}`, await updateTask(session, id, {
    title: text(formData, "title"),
    description: text(formData, "description"),
    assignedEmployeeId: text(formData, "assignedEmployeeId"),
    dueOn: text(formData, "dueOn"),
    priority: text(formData, "priority"),
    notes: text(formData, "notes"),
    expectedVersion: Number(text(formData, "expectedVersion")),
  }));
}

export async function setTaskStatusAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  back(`/crm/tasks/${id}`, await setTaskStatus(session, id, text(formData, "status"), Number(text(formData, "expectedVersion"))));
}

export async function addChecklistItemAction(formData: FormData) {
  const session = await requireUser();
  const taskId = text(formData, "taskId");
  back(`/crm/tasks/${taskId}`, await addChecklistItem(session, taskId, text(formData, "body")));
}

export async function toggleChecklistItemAction(formData: FormData) {
  const session = await requireUser();
  back(`/crm/tasks/${text(formData, "taskId")}`, await toggleChecklistItem(session, text(formData, "id")));
}

export async function saveRoutingRuleAction(formData: FormData) {
  const session = await requireUser();
  back("/admin/automation", await saveRoutingRule(session, text(formData, "departmentId"), text(formData, "mode")));
}

export async function saveStageAutomationAction(formData: FormData) {
  const session = await requireUser();
  back("/admin/automation", await saveStageAutomation(session, {
    stageId: text(formData, "stageId"),
    createTaskTitle: text(formData, "createTaskTitle"),
    createTaskDueDays: text(formData, "createTaskDueDays"),
    notify: formData.get("notify") === "on",
    requiredFields: formData.getAll("requiredFields").map(String),
    active: formData.get("active") === "on",
  }));
}

export async function submitRequestAction(formData: FormData) {
  const session = await requireUser();
  const result = await submitRequest(session, {
    type: text(formData, "type"),
    title: text(formData, "title"),
    body: text(formData, "body"),
    reviewerEmployeeId: text(formData, "reviewerEmployeeId"),
    startsOn: text(formData, "startsOn"),
    endsOn: text(formData, "endsOn"),
  });
  back(result.ok ? `/requests/${result.id}` : "/requests", result);
}

export async function decideRequestAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  const decision = text(formData, "decision") === "approved" ? "approved" : "rejected";
  back(`/requests/${id}`, await decideRequest(session, id, decision, text(formData, "note"), Number(text(formData, "expectedVersion"))));
}

export async function withdrawRequestAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  back(`/requests/${id}`, await withdrawRequest(session, id));
}
