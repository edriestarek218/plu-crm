"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { assignException, rebuildReconciliation, resolveException, resolveReconciliation, reviewInvoice } from "@/server/finance/controls";
import { enqueueJob } from "@/server/jobs/queue";
import { consumeRate } from "@/server/ops/rate";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function reviewInvoiceAction(formData: FormData) {
  const session = await requireUser();
  if (!(await consumeRate(`finance-review:${session.userId}`, 30, 60))) redirect("/finance/signoff?error=Too%20many%20review%20attempts");
  const action = String(formData.get("action") ?? "");
  if (action !== "review_completed" && action !== "approved" && action !== "rejected" && action !== "reopened") {
    redirect("/finance/signoff?error=Choose%20a%20review%20action");
  }
  const result = await reviewInvoice(session, {
    invoiceId: String(formData.get("invoiceId") ?? ""),
    action,
    expectedVersion: Number(formData.get("expectedVersion") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    reason: String(formData.get("reason") ?? ""),
    idempotencyKey: String(formData.get("idempotencyKey") ?? ""),
  });
  if (!result.ok) redirect(`/finance/signoff?error=${encodeURIComponent(result.error)}`);
  redirect("/finance/signoff?saved=1");
}

export async function resolveExceptionAction(formData: FormData) {
  const session = await requireUser();
  const result = await resolveException(session, {
    id: String(formData.get("id") ?? ""),
    expectedVersion: Number(formData.get("expectedVersion") ?? ""),
    notes: String(formData.get("notes") ?? ""),
    reopen: formData.get("reopen") === "1",
  });
  if (!result.ok) redirect(`/finance/exceptions?error=${encodeURIComponent(result.error)}`);
  redirect("/finance/exceptions?saved=1");
}

export async function assignExceptionAction(formData: FormData) {
  const session = await requireUser();
  const result = await assignException(session, String(formData.get("id") ?? ""), Number(formData.get("expectedVersion") ?? ""), String(formData.get("assignee") ?? ""));
  if (!result.ok) redirect(`/finance/exceptions?error=${encodeURIComponent(result.error)}`);
  redirect("/finance/exceptions?saved=1");
}

export async function rebuildReconciliationAction() {
  const session = await requireUser();
  if (!(await consumeRate(`finance-reconcile:${session.userId}`, 10, 60))) redirect("/finance/reconciliation?error=Too%20many%20scans");
  const queued = await enqueueJob(session, "finance.reconcile", `reconcile:${new Date().toISOString().slice(0, 16)}`);
  if (!queued.ok) {
    const direct = await rebuildReconciliation(session);
    if (!direct.ok) redirect(`/finance/reconciliation?error=${encodeURIComponent(direct.error)}`);
  }
  redirect("/finance/reconciliation?saved=1");
}

export async function resolveReconciliationAction(formData: FormData) {
  const session = await requireUser();
  const result = await resolveReconciliation(session, {
    caseId: String(formData.get("caseId") ?? ""),
    expectedVersion: Number(formData.get("expectedVersion") ?? ""),
    salesInvoiceId: String(formData.get("salesInvoiceId") ?? ""),
    notes: String(formData.get("notes") ?? ""),
  });
  if (!result.ok) redirect(`/finance/reconciliation?error=${encodeURIComponent(result.error)}`);
  redirect("/finance/reconciliation?saved=1");
}
