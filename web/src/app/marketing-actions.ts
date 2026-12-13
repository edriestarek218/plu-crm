"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { attributeLead, recordSpend, saveCampaign, verifySpend } from "@/server/marketing/control";
import { confirmPartnerStep, createPartnerCase, setPartnerException } from "@/server/partners/control";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "");
}

function back(path: string, result: { ok: boolean; error?: string }) {
  redirect(result.ok ? `${path}?saved=1` : `${path}?error=${encodeURIComponent(result.error ?? "Forbidden")}`);
}

export async function saveCampaignAction(formData: FormData) {
  const session = await requireUser();
  const result = await saveCampaign(session, {
    code: text(formData, "code"), name: text(formData, "name"), channel: text(formData, "channel"), paid: text(formData, "paid"),
    department: text(formData, "department"), startDate: text(formData, "startDate"), endDate: text(formData, "endDate"),
    budget: text(formData, "budget"), status: text(formData, "status"),
  });
  back("/marketing", result);
}

export async function recordSpendAction(formData: FormData) {
  const session = await requireUser();
  const result = await recordSpend(session, { campaignId: text(formData, "campaignId"), month: text(formData, "month"), amount: text(formData, "amount"), evidence: text(formData, "evidence") });
  back("/marketing", result);
}

export async function verifySpendAction(formData: FormData) {
  const session = await requireUser();
  const result = await verifySpend(session, { id: text(formData, "id"), expectedVersion: Number(text(formData, "expectedVersion")) });
  back("/marketing", result);
}

export async function attributeLeadAction(formData: FormData) {
  const session = await requireUser();
  const result = await attributeLead(session, {
    leadNumber: text(formData, "leadNumber"), campaignId: text(formData, "campaignId"), source: text(formData, "source"),
    channel: text(formData, "channel"), paid: text(formData, "paid"), evidence: text(formData, "evidence"),
  });
  back("/marketing", result);
}

export async function createPartnerCaseAction(formData: FormData) {
  const session = await requireUser();
  const result = await createPartnerCase(session, {
    month: text(formData, "month"), partner: text(formData, "partner"), invoiceRef: text(formData, "invoiceRef"), leadRef: text(formData, "leadRef"),
    partnerItem: text(formData, "partnerItem"), evidence: text(formData, "evidence"), notes: text(formData, "notes"),
  });
  back("/partners", result);
}

export async function confirmPartnerStepAction(formData: FormData) {
  const session = await requireUser();
  const result = await confirmPartnerStep(session, { id: text(formData, "id"), expectedVersion: Number(text(formData, "expectedVersion")), step: text(formData, "step") });
  back("/partners", result);
}

export async function partnerExceptionAction(formData: FormData) {
  const session = await requireUser();
  const result = await setPartnerException(session, {
    id: text(formData, "id"), expectedVersion: Number(text(formData, "expectedVersion")),
    exception: text(formData, "exception"), resolve: text(formData, "resolve") === "yes", note: text(formData, "note"),
  });
  back("/partners", result);
}
