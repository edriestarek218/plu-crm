"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { addExternalRef, addNote, archiveContact, archiveCustomer, createCustomer, saveContact, saveCustomerCustom, updateCustomer } from "@/server/crm/customers";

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
  };
}

export async function createCustomerAction(formData: FormData) {
  const session = await requireUser();
  const result = await createCustomer(session, customerInput(formData));
  if (!result.ok) redirect(`/crm/customers/new?error=${encodeURIComponent(result.error)}`);
  redirect(`/crm/customers/${result.id}`);
}

export async function updateCustomerAction(formData: FormData) {
  const session = await requireUser();
  const id = String(formData.get("id") ?? "");
  const result = await updateCustomer(session, id, customerInput(formData));
  if (!result.ok) redirect(`/crm/customers/${id}?error=${encodeURIComponent(result.error)}`);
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
  const result = await saveCustomerCustom(session, id, fieldId, String(formData.get("value") ?? ""));
  if (!result.ok) redirect(`/crm/customers/${id}?error=${encodeURIComponent(result.error)}`);
  redirect(`/crm/customers/${id}?saved=1`);
}
