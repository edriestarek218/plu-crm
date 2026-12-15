"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { AUDIENCE_FILTERS, createSend, queueSend, saveAudience, saveTemplate, setTemplateStatus, setWhatsAppCampaignSwitch } from "@/server/marketing/outreach";

const PAGE = "/marketing/outreach";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "");
}

function back(result: { ok: boolean; error?: string }) {
  redirect(result.ok ? `${PAGE}?saved=1` : `${PAGE}?error=${encodeURIComponent(result.error ?? "Not saved.")}`);
}

export async function saveTemplateAction(formData: FormData) {
  const session = await requireUser();
  back(await saveTemplate(session, {
    id: text(formData, "id") || undefined,
    channel: text(formData, "channel"),
    name: text(formData, "name"),
    language: text(formData, "language"),
    category: text(formData, "category"),
    subject: text(formData, "subject"),
    body: text(formData, "body"),
    expectedVersion: Number(text(formData, "expectedVersion")),
  }));
}

export async function setTemplateStatusAction(formData: FormData) {
  const session = await requireUser();
  back(await setTemplateStatus(session, text(formData, "id"), text(formData, "status"), text(formData, "note"), Number(text(formData, "expectedVersion"))));
}

export async function saveAudienceAction(formData: FormData) {
  const session = await requireUser();
  back(await saveAudience(session, {
    name: text(formData, "name"),
    filters: Object.fromEntries(AUDIENCE_FILTERS.map((key) => [key, text(formData, key)])),
  }));
}

export async function createSendAction(formData: FormData) {
  const session = await requireUser();
  back(await createSend(session, { name: text(formData, "name"), templateId: text(formData, "templateId"), audienceId: text(formData, "audienceId") }));
}

export async function queueSendAction(formData: FormData) {
  const session = await requireUser();
  back(await queueSend(session, text(formData, "id"), Number(text(formData, "expectedVersion"))));
}

export async function setWhatsAppCampaignSwitchAction(formData: FormData) {
  const session = await requireUser();
  back(await setWhatsAppCampaignSwitch(session, text(formData, "enabled") === "yes"));
}
