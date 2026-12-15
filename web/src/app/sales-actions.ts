"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { approveTarget, recordEvidence, recordExternalOrder, recordHandover, reviewEvidence, saveTarget } from "@/server/sales/operations";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function back(path: string, error?: string) {
  redirect(error ? `${path}?error=${encodeURIComponent(error)}` : `${path}?saved=1`);
}

export async function recordOrderAction(formData: FormData) {
  const session = await requireUser();
  const result = await recordExternalOrder(session, {
    sourceSystem: String(formData.get("sourceSystem") ?? ""),
    externalOrderId: String(formData.get("externalOrderId") ?? ""),
    department: String(formData.get("department") ?? ""),
    customerId: String(formData.get("customerId") ?? ""),
    leadId: String(formData.get("leadId") ?? ""),
    orderDate: String(formData.get("orderDate") ?? ""),
    authorizedValue: String(formData.get("authorizedValue") ?? ""),
    // A CRM user records a request; only the source system's integration may acknowledge, confirm or cancel it.
    orderStatus: "requested",
    executionStatus: String(formData.get("executionStatus") ?? ""),
    invoiceReference: String(formData.get("invoiceReference") ?? ""),
    sourceVersion: String(formData.get("sourceVersion") ?? ""),
    authoritative: false,
    expectedVersion: formData.get("expectedVersion") ? Number(formData.get("expectedVersion")) : undefined,
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  });
  if (!result.ok) back("/sales/orders", result.error);
  back("/sales/orders");
}

export async function recordEvidenceAction(formData: FormData) {
  const session = await requireUser();
  const result = await recordEvidence(session, {
    department: String(formData.get("department") ?? ""),
    leadId: String(formData.get("leadId") ?? ""),
    externalOrderRefId: String(formData.get("externalOrderRefId") ?? ""),
    evidenceType: String(formData.get("evidenceType") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  });
  if (!result.ok) back("/sales/evidence", result.error);
  back("/sales/evidence");
}

export async function reviewEvidenceAction(formData: FormData) {
  const session = await requireUser();
  const result = await reviewEvidence(session, {
    id: String(formData.get("id") ?? ""),
    expectedVersion: Number(formData.get("expectedVersion") ?? ""),
    outcome: String(formData.get("outcome") ?? ""),
  });
  if (!result.ok) back("/sales/evidence", result.error);
  back("/sales/evidence");
}

export async function recordHandoverAction(formData: FormData) {
  const session = await requireUser();
  const status = formData.get("status") === "complete" ? "complete" : "pending";
  const result = await recordHandover(session, {
    department: String(formData.get("department") ?? ""),
    leadId: String(formData.get("leadId") ?? ""),
    externalOrderRefId: String(formData.get("externalOrderRefId") ?? ""),
    status,
    note: String(formData.get("note") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  });
  if (!result.ok) back("/sales/handover", result.error);
  back("/sales/handover");
}

export async function saveTargetAction(formData: FormData) {
  const session = await requireUser();
  const scope = formData.get("scope") === "employee" ? "employee" : "department";
  const result = await saveTarget(session, {
    scope,
    employeeId: String(formData.get("employeeId") ?? ""),
    department: String(formData.get("department") ?? ""),
    periodLabel: String(formData.get("periodLabel") ?? ""),
    targetType: String(formData.get("targetType") ?? ""),
    targetValue: String(formData.get("targetValue") ?? ""),
    targetCommission: String(formData.get("targetCommission") ?? ""),
  });
  if (!result.ok) back("/sales/targets", result.error);
  back("/sales/targets");
}

export async function approveTargetAction(formData: FormData) {
  const session = await requireUser();
  const result = await approveTarget(session, {
    id: String(formData.get("id") ?? ""),
    expectedVersion: Number(formData.get("expectedVersion") ?? ""),
  });
  if (!result.ok) back("/sales/targets", result.error);
  back("/sales/targets");
}
