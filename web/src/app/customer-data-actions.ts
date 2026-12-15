"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { archiveAddress, saveAddress } from "@/server/crm/addresses";
import { mergeCustomers } from "@/server/crm/customer-merge";
import { saveGroup, setCustomerGroups } from "@/server/crm/groups";
import { markLeadQualified } from "@/server/crm/leads";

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

export async function saveAddressAction(formData: FormData) {
  const session = await requireUser();
  const customerId = text(formData, "customerId");
  const result = await saveAddress(session, {
    id: text(formData, "id") || undefined,
    customerId,
    label: text(formData, "label"),
    line1: text(formData, "line1"),
    area: text(formData, "area"),
    city: text(formData, "city"),
    governorate: text(formData, "governorate"),
    isDefault: formData.get("isDefault") === "on",
  });
  back(`/crm/customers/${customerId}?tab=addresses`, result);
}

export async function archiveAddressAction(formData: FormData) {
  const session = await requireUser();
  back(`/crm/customers/${text(formData, "customerId")}?tab=addresses`, await archiveAddress(session, text(formData, "id")));
}

export async function setCustomerGroupsAction(formData: FormData) {
  const session = await requireUser();
  const customerId = text(formData, "customerId");
  back(`/crm/customers/${customerId}?tab=overview`, await setCustomerGroups(session, customerId, formData.getAll("groupId").map(String)));
}

export async function saveGroupAction(formData: FormData) {
  const session = await requireUser();
  back("/crm/customers/groups", await saveGroup(session, { id: text(formData, "id") || undefined, key: text(formData, "key"), name: text(formData, "name"), archived: formData.get("archived") === "on" }));
}

export async function mergeCustomersAction(formData: FormData) {
  const session = await requireUser();
  const result = await mergeCustomers(session, {
    survivorId: text(formData, "survivorId"),
    mergedId: text(formData, "mergedId"),
    survivorVersion: Number(text(formData, "survivorVersion")),
    mergedVersion: Number(text(formData, "mergedVersion")),
  });
  if (result.ok) redirect(`/crm/customers/${result.id}?saved=1`);
  back("/crm/customers/duplicates", result);
}

export async function markLeadQualifiedAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  back(`/crm/leads/${id}`, await markLeadQualified(session, id));
}
