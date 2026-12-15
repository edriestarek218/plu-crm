"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { addExternalRef, addNote, archiveContact, archiveCustomer, createCustomer, saveContact, saveContactCustom, saveCustomerCustom, updateCustomer } from "@/server/crm/customers";
import { archiveLead, createLead, moveLeadStage, saveLeadCustom, updateLead } from "@/server/crm/leads";
import { completeTask, createTask, recordFollowUp } from "@/server/crm/work";
import { saveSavedView } from "@/server/crm/views";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function customerInput(formData: FormData) {
  return {
    kind: String(formData.get("kind") ?? "individual"),
    displayName: String(formData.get("displayName") ?? ""),
    status: String(formData.get("status") ?? "active"),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    preferredLanguage: String(formData.get("preferredLanguage") ?? ""),
    assignedEmployeeId: String(formData.get("assignedEmployeeId") ?? ""),
    departmentId: String(formData.get("departmentId") ?? ""),
    acquisitionSource: String(formData.get("acquisitionSource") ?? ""),
    tags: String(formData.get("tags") ?? ""),
    emailPreference: formData.get("emailPreference") === "on",
    phonePreference: formData.get("phonePreference") === "on",
    whatsappMarketing: formData.get("whatsappMarketing") === "on",
    emailMarketing: formData.get("emailMarketing") === "on",
    sms: formData.get("sms") === "on",
    preferredCurrency: String(formData.get("preferredCurrency") ?? ""),
    expectedVersion: formData.get("expectedVersion") ? Number(formData.get("expectedVersion")) : undefined,
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  };
}

export async function createCustomerAction(_prev: { error?: string } | null | void, formData: FormData) {
  const session = await requireUser();
  const result = await createCustomer(session, customerInput(formData));
  if (!result.ok) return { error: result.error };
  redirect(`/crm/customers/${result.id}`);
}

export async function updateCustomerAction(_prev: { error?: string } | null | void, formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const result = await updateCustomer(session, id, customerInput(formData));
  if (!result.ok) return { error: result.error };
  redirect(`/crm/customers/${id}?saved=1`);
}

export async function archiveCustomerAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const result = await archiveCustomer(session, id);
  if (!result.ok) redirect(`/crm/customers/${id}?error=${encodeURIComponent(result.error)}`);
  redirect("/crm/customers?archived=yes");
}

export async function addNoteAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const result = await addNote(session, id, String(formData.get("body") ?? ""));
  if (!result.ok) redirect(`/crm/customers/${id}?tab=notes&error=${encodeURIComponent(result.error)}`);
  redirect(`/crm/customers/${id}?tab=notes&saved=1`);
}

export async function addReferenceAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const result = await addExternalRef(session, id, String(formData.get("sourceLabel") ?? ""), String(formData.get("externalId") ?? ""));
  if (!result.ok) redirect(`/crm/customers/${id}?tab=references&error=${encodeURIComponent(result.error)}`);
  redirect(`/crm/customers/${id}?tab=references&saved=1`);
}

export async function saveContactAction(formData: FormData) {
  const session = await requireUser();
  const customerId = String(formData.get("customerId") ?? "");
  const result = await saveContact(session, {
    id: String(formData.get("contactId") ?? "") || undefined,
    customerId,
    name: String(formData.get("name") ?? ""),
    jobTitle: String(formData.get("jobTitle") ?? ""),
    email: String(formData.get("email") ?? ""),
    phone: String(formData.get("phone") ?? ""),
    isPrimary: formData.get("isPrimary") === "on",
    expectedVersion: formData.get("expectedVersion") ? Number(formData.get("expectedVersion")) : undefined,
  });
  if (!result.ok) redirect(`/crm/customers/${customerId}?tab=contacts&error=${encodeURIComponent(result.error)}`);
  redirect(`/crm/customers/${customerId}?tab=contacts&saved=1`);
}

export async function archiveContactAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("contactId") ?? "");
  const customerId = String(formData.get("customerId") ?? "");
  const result = await archiveContact(session, id);
  if (!result.ok) redirect(`/crm/contacts?error=${encodeURIComponent(result.error)}`);
  redirect(customerId ? `/crm/customers/${customerId}?tab=contacts` : "/crm/contacts");
}

export async function saveCustomAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const fieldId = String(formData.get("fieldId") ?? "");
  const result = await saveCustomerCustom(session, id, fieldId, String(formData.get("value") ?? ""), Number(formData.get("expectedVersion") ?? 0));
  if (!result.ok) redirect(`/crm/customers/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/crm/customers/${id}?saved=1`);
}

export async function saveContactCustomAction(formData: FormData) {
  const session = await requireUser();
  const customerId = String(formData.get("customerId") ?? "");
  const result = await saveContactCustom(session, String(formData.get("contactId") ?? ""), String(formData.get("fieldId") ?? ""), String(formData.get("value") ?? ""), Number(formData.get("expectedVersion") ?? 0));
  if (!result.ok) redirect(`/crm/customers/${customerId}?tab=contacts&error=${encodeURIComponent(result.error)}`);
  redirect(`/crm/customers/${customerId}?tab=contacts&saved=1`);
}

function leadInput(formData: FormData) {
  return {
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    customerId: String(formData.get("customerId") ?? ""),
    newCustomerName: String(formData.get("newCustomerName") ?? ""),
    newCustomerEmail: String(formData.get("newCustomerEmail") ?? ""),
    newCustomerPhone: String(formData.get("newCustomerPhone") ?? ""),
    departmentId: String(formData.get("departmentId") ?? ""),
    assignedEmployeeId: String(formData.get("assignedEmployeeId") ?? ""),
    pipelineId: String(formData.get("pipelineId") ?? ""),
    source: String(formData.get("source") ?? ""),
    priority: String(formData.get("priority") ?? "normal"),
    estimatedValue: String(formData.get("estimatedValue") ?? ""),
    probability: formData.has("probability") ? String(formData.get("probability")) : undefined,
    currency: String(formData.get("currency") ?? ""),
    expectedClose: String(formData.get("expectedClose") ?? ""),
    nextFollowUp: String(formData.get("nextFollowUp") ?? ""),
    tags: String(formData.get("tags") ?? ""),
    importedLeadId: String(formData.get("importedLeadId") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
    expectedVersion: formData.get("expectedVersion") ? Number(formData.get("expectedVersion")) : undefined,
    confirmCustomerId: String(formData.get("confirmCustomerId") ?? ""),
  };
}

export async function createLeadAction(formData: FormData) {
  const session = await requireUser();
  const result = await createLead(session, leadInput(formData));
  if (!result.ok) {
    const extra = result as { confirmCustomerId?: string; confirmName?: string };
    const confirm = extra.confirmCustomerId ? `&confirm=${extra.confirmCustomerId}&confirmName=${encodeURIComponent(extra.confirmName ?? "")}` : "";
    redirect(`/crm/leads/new?error=${encodeURIComponent(result.error)}${confirm}`);
  }
  redirect(`/crm/leads/${result.id}`);
}

export async function updateLeadAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const result = await updateLead(session, id, leadInput(formData));
  if (!result.ok) redirect(`/crm/leads/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/crm/leads/${id}?saved=1`);
}

export async function moveLeadStageAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const version = Number(formData.get("expectedVersion") ?? "");
  const result = await moveLeadStage(session, id, String(formData.get("stageId") ?? ""), String(formData.get("reason") ?? ""), Number.isFinite(version) ? version : undefined);
  const returnTo = String(formData.get("return") ?? "");
  const back = returnTo || `/crm/leads/${id}`;
  if (!result.ok) redirect(withQuery(back, "error", result.error));
  redirect(withQuery(back, "moved", "1"));
}

export async function archiveLeadAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const result = await archiveLead(session, id);
  if (!result.ok) redirect(`/crm/leads/${id}?error=${encodeURIComponent(result.error)}`);
  redirect("/crm/leads?archived=yes");
}

export async function createTaskAction(formData: FormData) {
  const session = await requireUser();
  const result = await createTask(session, {
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    customerId: String(formData.get("customerId") ?? ""),
    leadId: String(formData.get("leadId") ?? ""),
    parentTaskId: String(formData.get("parentTaskId") ?? "") || undefined,
    assignedEmployeeId: String(formData.get("assignedEmployeeId") ?? ""),
    dueOn: String(formData.get("dueOn") ?? ""),
    priority: String(formData.get("priority") ?? "normal"),
  });
  const requested = String(formData.get("return") ?? "");
  // Only same-site CRM paths: the field comes from the form and must not redirect elsewhere.
  const back = requested.startsWith("/crm/") && !requested.startsWith("//") ? requested : "/crm/tasks";
  if (!result.ok) redirect(withQuery(back, "error", result.error));
  redirect(back);
}

export async function completeTaskAction(formData: FormData) {
  const session = await requireUser();
  const result = await completeTask(session, String(formData.get("id") ?? ""), Number(formData.get("expectedVersion") ?? 0));
  const requested = String(formData.get("return") ?? "");
  const back = requested.startsWith("/crm/") && !requested.startsWith("//") ? requested : "";
  if (!result.ok) redirect(back ? withQuery(back, "error", result.error) : `/crm/tasks?error=${encodeURIComponent(result.error)}`);
  redirect(back || "/crm/tasks?view=done");
}

export async function recordFollowUpAction(formData: FormData) {
  const session = await requireUser();
  const leadId = String(formData.get("leadId") ?? "");
  const result = await recordFollowUp(session, {
    leadId,
    customerId: String(formData.get("customerId") ?? ""),
    scheduledOn: String(formData.get("scheduledOn") ?? ""),
    method: String(formData.get("method") ?? ""),
    outcome: String(formData.get("outcome") ?? ""),
    body: String(formData.get("body") ?? ""),
    nextOn: String(formData.get("nextOn") ?? ""),
  });
  const back = leadId ? `/crm/leads/${leadId}?tab=followups` : "/crm/follow-ups";
  if (!result.ok) redirect(withQuery(back, "error", result.error));
  redirect(back);
}

function withQuery(path: string, key: string, value: string) {
  return `${path}${path.includes("?") ? "&" : "?"}${key}=${encodeURIComponent(value)}`;
}

export async function saveLeadCustomAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const result = await saveLeadCustom(session, id, String(formData.get("fieldId") ?? ""), String(formData.get("value") ?? ""), Number(formData.get("expectedVersion") ?? 0));
  if (!result.ok) redirect(withQuery(`/crm/leads/${id}`, "error", result.error));
  redirect(`/crm/leads/${id}?saved=1`);
}

export async function saveViewAction(formData: FormData) {
  const session = await requireUser();
  const datasetKey = String(formData.get("datasetKey") ?? "lead");
  await saveSavedView(session, {
    datasetKey,
    viewMode: String(formData.get("viewMode") ?? "list"),
    filters: { q: String(formData.get("q") ?? ""), status: String(formData.get("status") ?? ""), view: String(formData.get("view") ?? ""), priority: String(formData.get("priority") ?? "") },
    columnKeys: [...formData.getAll("column"), ...String(formData.get("columnKeys") ?? "").split(",")].map((key) => String(key).trim()).filter(Boolean),
  });
  const home = datasetKey === "ticket" ? "/crm/tickets" : datasetKey === "lead" ? "/crm/leads" : "/crm/customers";
  redirect(`${home}?saved=1`);
}
