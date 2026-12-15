"use server";

import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { authenticate, canSeeFinance, clearSession, canManageStudio, requestMeta, revokeUserSessions, setSession } from "@/server/auth";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { commitImport, stageImport } from "@/server/import-workbook";
import { parseDecimalInput, updateManualCosts } from "@/server/invoices";
import {
  addFormulaTestCase,
  approveFormula,
  createDraftEquation,
  lockCalculationPeriod,
  previewFormula,
  publishFormula,
  runTestsForFormula,
  saveDraft,
  unlockCalculationPeriod,
} from "@/server/formula-admin";
import { changeFieldDataType, createDataset, createField, moveField, saveInvoiceFieldValues, updateFieldPresentation } from "@/server/columns";
import { ROLE_CODES } from "@/lib/field-types";
import { getSession } from "@/server/auth";
import { blocked, clearFailures, recordFailure } from "@/server/ops/limits";
import { landingFor } from "@/server/permissions";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function loginAction(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const bucket = `login:${email.trim().toLowerCase()}`;
  if (blocked(bucket, 8, 60_000)) redirect("/login?error=rate");
  const session = await authenticate(email, password, await requestMeta());
  if (!session) {
    recordFailure(bucket, 60_000);
    redirect("/login?error=1");
  }
  clearFailures(bucket);
  await setSession(session);
  redirect(session.mustChangePassword ? "/account/password" : landingFor(session.roles));
}

export async function changePasswordAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const next = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (next.length < 12 || next !== confirm) redirect("/account/password?error=1");
  await db.update(users).set({ passwordHash: await bcrypt.hash(next, 12), mustChangePassword: false, passwordExpiresAt: null }).where(eq(users.id, session.userId));
  await revokeUserSessions(session.userId);
  await setSession(session);
  redirect("/");
}

export async function logoutAction() {
  await clearSession();
  redirect("/login");
}

export async function setDirectionAction(formData: FormData) {
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  const dir = formData.get("dir") === "rtl" ? "rtl" : "ltr";
  jar.set("plu_dir", dir, { path: "/", sameSite: "lax" });
  redirect(String(formData.get("return") || "/"));
}

export async function setSidebarAction(formData: FormData) {
  const { cookies } = await import("next/headers");
  await requireUser();
  const jar = await cookies();
  jar.set("plu_sidebar", formData.get("collapsed") === "true" ? "collapsed" : "expanded", { path: "/", sameSite: "lax" });
  redirect(String(formData.get("return") || "/"));
}

export async function saveCostsAction(formData: FormData) {
  const session = await requireUser();
  if (!canSeeFinance(session)) redirect("/denied");
  const id = String(formData.get("invoiceId"));
  const returnTo = String(formData.get("returnTo") ?? "").startsWith("/finance/")
    ? String(formData.get("returnTo"))
    : `/finance/invoices?invoice=${id}`;
  const fail = (message: string) => {
    const sep = returnTo.includes("?") ? "&" : "?";
    redirect(`${returnTo}${sep}error=${encodeURIComponent(message)}`);
  };
  const actual = parseDecimalInput(String(formData.get("actualDeliveryExpense") ?? ""));
  const other = parseDecimalInput(String(formData.get("otherDirectExpenses") ?? ""));
  if (!actual.ok) fail(actual.error);
  if (!other.ok) fail(other.error);
  const entries = new Map<string, string[]>();
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("value:") || typeof value !== "string") continue;
    const fieldId = key.slice("value:".length);
    entries.set(fieldId, [...(entries.get(fieldId) ?? []), value]);
  }
  const custom = [...entries.entries()].map(([fieldId, values]) => ({
    fieldId,
    raw: values.map((item) => item.trim()).filter(Boolean).join(","),
    expectedVersion: formData.get(`version:${fieldId}`) ? Number(formData.get(`version:${fieldId}`)) : undefined,
  }));
  if (custom.length) {
    const saved = await saveInvoiceFieldValues(session, id, custom);
    if (!saved.ok) {
      if (saved.error === "Forbidden") redirect("/denied");
      fail(saved.error);
    }
  }
  const result = await updateManualCosts(session, id, {
    actualDeliveryExpense: String(formData.get("actualDeliveryExpense") ?? ""),
    otherDirectExpenses: String(formData.get("otherDirectExpenses") ?? ""),
    expectedVersion: Number(formData.get("expectedVersion") ?? ""),
  });
  if (!result.ok) {
    if (result.error === "Forbidden") redirect("/denied");
    fail(result.error);
  }
  const sep = returnTo.includes("?") ? "&" : "?";
  redirect(`${returnTo}${sep}saved=1`);
}

export async function importAction(formData: FormData) {
  const session = await requireUser();
  if (!canSeeFinance(session)) redirect("/denied");
  const department = formData.get("department") === "Events" ? "Events" : "Flowers";
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/finance/invoices?error=Choose%20a%20workbook");
  const buffer = Buffer.from(await file.arrayBuffer());
  const staged = await stageImport(session, department, file.name, buffer);
  if (!staged.ok) redirect("/denied");
  if (staged.headerError) {
    redirect(`/finance/invoices?error=${encodeURIComponent(staged.headerError)}`);
  }
  redirect(`/finance/invoices?batch=${staged.batchId}`);
}

export async function commitImportAction(formData: FormData) {
  const session = await requireUser();
  if (!canSeeFinance(session)) redirect("/denied");
  const batchId = String(formData.get("batchId"));
  const result = await commitImport(session, batchId, String(formData.get("idempotencyKey") ?? "") || undefined);
  if (!result.ok && result.error === "Forbidden") redirect("/denied");
  redirect(result.ok ? "/finance/invoices?imported=1" : `/finance/invoices?batch=${batchId}&error=${encodeURIComponent(result.error)}`);
}

function columnReturn(formData: FormData, extra: string) {
  const dataset = encodeURIComponent(String(formData.get("datasetKey") || "sales_invoice"));
  const field = String(formData.get("fieldId") || "");
  const fieldQuery = field ? `&field=${encodeURIComponent(field)}` : "";
  return `/studio/columns?dataset=${dataset}${fieldQuery}${extra}`;
}

function permissionsFrom(formData: FormData) {
  return ROLE_CODES.map((roleCode) => ({
    roleCode,
    canRead: formData.get(`read_${roleCode}`) === "on",
    canWrite: formData.get(`write_${roleCode}`) === "on",
  }));
}

export async function createDatasetAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const result = await createDataset(session, {
    key: String(formData.get("key") ?? ""),
    name: String(formData.get("name") ?? ""),
    nameAr: String(formData.get("nameAr") ?? ""),
  });
  redirect(result.ok ? `/studio/columns?dataset=${encodeURIComponent(String(formData.get("key")))}&saved=1` : `/studio/columns?error=${encodeURIComponent(result.error)}`);
}

export async function createColumnAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const options = String(formData.get("options") ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const result = await createField(session, {
    datasetKey: String(formData.get("datasetKey") || "sales_invoice"),
    key: String(formData.get("key") ?? ""),
    label: String(formData.get("label") ?? ""),
    labelAr: String(formData.get("labelAr") ?? ""),
    description: String(formData.get("description") ?? ""),
    dataType: String(formData.get("dataType") ?? ""),
    sourceKind: String(formData.get("sourceKind") ?? ""),
    required: formData.get("required") === "on",
    options,
    referenceDatasetKey: String(formData.get("referenceDatasetKey") ?? "") || undefined,
    defaultText: String(formData.get("defaultText") ?? ""),
    permissions: permissionsFrom(formData),
    importHeader: formData.has("importHeader") ? String(formData.get("importHeader") ?? "") : undefined,
  });
  const dataset = encodeURIComponent(String(formData.get("datasetKey") || "sales_invoice"));
  redirect(result.ok ? `/studio/columns?dataset=${dataset}&field=${result.id}&saved=1` : `/studio/columns?dataset=${dataset}&error=${encodeURIComponent(result.error)}`);
}

export async function updateColumnAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const maxLength = String(formData.get("maxLength") ?? "");
  const result = await updateFieldPresentation(session, String(formData.get("fieldId")), {
    label: String(formData.get("label") ?? ""),
    labelAr: String(formData.get("labelAr") ?? ""),
    description: String(formData.get("description") ?? ""),
    sortOrder: Number(formData.get("sortOrder") ?? 0),
    hidden: formData.get("hidden") === "on",
    required: formData.get("required") === "on",
    archived: formData.get("archived") === "on",
    readOnly: formData.get("readOnly") === "on",
    defaultText: String(formData.get("defaultText") ?? ""),
    options: String(formData.get("options") ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    validation: {
      min: String(formData.get("min") ?? "") || undefined,
      max: String(formData.get("max") ?? "") || undefined,
      maxLength: maxLength ? Number(maxLength) : undefined,
      pattern: String(formData.get("pattern") ?? "") || undefined,
    },
    referenceDatasetKey: String(formData.get("referenceDatasetKey") ?? "") || null,
    permissions: permissionsFrom(formData),
    importHeader: formData.has("importHeader") ? String(formData.get("importHeader") ?? "") : undefined,
  });
  redirect(result.ok ? columnReturn(formData, "&saved=1") : columnReturn(formData, `&error=${encodeURIComponent(result.error)}`));
}

export async function moveColumnAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const direction = formData.get("direction") === "up" ? "up" : "down";
  const result = await moveField(session, String(formData.get("fieldId")), direction);
  redirect(result.ok ? columnReturn(formData, "&saved=1") : columnReturn(formData, `&error=${encodeURIComponent(result.error)}`));
}

export async function changeColumnTypeAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const result = await changeFieldDataType(session, String(formData.get("fieldId")), String(formData.get("dataType") ?? ""), {
    approvedMigration: formData.get("approvedMigration") === "on",
  });
  redirect(result.ok ? columnReturn(formData, "&saved=1") : columnReturn(formData, `&error=${encodeURIComponent(result.error)}`));
}

export async function saveDraftAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const key = String(formData.get("formulaKey"));
  const result = await saveDraft(session, key, String(formData.get("expression") ?? ""));
  redirect(result.ok ? `/studio/equations/${key}?draft=${result.versionId}` : `/studio/equations/${key}?error=${encodeURIComponent(result.error)}`);
}

export async function runTestsAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const key = String(formData.get("formulaKey"));
  const expression = String(formData.get("expression") ?? "");
  const result = await runTestsForFormula(session, key, expression || undefined);
  const payload = result.ok ? encodeURIComponent(JSON.stringify(result.results)) : "";
  redirect(
    result.ok
      ? `/studio/equations/${key}?tests=${payload}`
      : `/studio/equations/${key}?error=${encodeURIComponent(result.error)}`,
  );
}

export async function publishAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const key = String(formData.get("formulaKey"));
  const result = await publishFormula(session, key, String(formData.get("versionId")));
  redirect(result.ok ? `/studio/equations/${key}?published=1` : `/studio/equations/${key}?error=${encodeURIComponent(result.error)}`);
}

export async function approveEquationAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const key = String(formData.get("formulaKey"));
  const result = await approveFormula(session, key, String(formData.get("versionId")), String(formData.get("note") ?? ""));
  redirect(result.ok ? `/studio/equations/${key}?approved=1` : `/studio/equations/${key}?error=${encodeURIComponent(result.error)}`);
}

export async function previewEquationAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const key = String(formData.get("formulaKey"));
  const result = await previewFormula(session, key, String(formData.get("expression") ?? ""));
  const payload = result.ok ? encodeURIComponent(JSON.stringify({ changed: result.changed, locked: result.locked, rows: result.rows })) : "";
  redirect(result.ok ? `/studio/equations/${key}?preview=${payload}` : `/studio/equations/${key}?error=${encodeURIComponent(result.error)}`);
}

export async function createEquationAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const permissions = ROLE_CODES.map((roleCode) => ({
    roleCode,
    canRead: formData.get(`read_${roleCode}`) === "on",
    canWrite: false,
  }));
  const newKey = String(formData.get("outputKey") ?? "").trim();
  const result = await createDraftEquation(session, {
    datasetKey: String(formData.get("datasetKey") ?? ""),
    key: String(formData.get("key") ?? ""),
    name: String(formData.get("name") ?? ""),
    nameAr: String(formData.get("nameAr") ?? ""),
    description: String(formData.get("description") ?? ""),
    expression: String(formData.get("expression") ?? ""),
    outputFieldKey: newKey ? undefined : String(formData.get("outputFieldKey") ?? ""),
    newOutput: newKey
      ? {
          key: newKey,
          label: String(formData.get("outputLabel") ?? ""),
          dataType: String(formData.get("outputType") ?? "decimal"),
          permissions,
        }
      : undefined,
    sourceWorkbook: String(formData.get("sourceWorkbook") ?? ""),
    sourceSheet: String(formData.get("sourceSheet") ?? ""),
    sourceCell: String(formData.get("sourceCell") ?? ""),
  });
  redirect(result.ok ? `/studio/equations/${result.key}` : `/studio/equations?error=${encodeURIComponent(result.error)}`);
}

export async function addEquationTestAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const key = String(formData.get("formulaKey"));
  const result = await addFormulaTestCase(session, key, {
    description: String(formData.get("description") ?? ""),
    expected: String(formData.get("expected") ?? ""),
    row: rowFromLines(String(formData.get("inputs") ?? "")),
  });
  redirect(result.ok ? `/studio/equations/${key}?test=1` : `/studio/equations/${key}?error=${encodeURIComponent(result.error)}`);
}

export async function lockPeriodAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const result = await lockCalculationPeriod(session, {
    datasetKey: String(formData.get("datasetKey") ?? ""),
    periodStart: String(formData.get("periodStart") ?? ""),
    periodEnd: String(formData.get("periodEnd") ?? ""),
    note: String(formData.get("note") ?? ""),
  });
  redirect(result.ok ? "/studio/equations?locked=1" : `/studio/equations?error=${encodeURIComponent(result.error)}`);
}

export async function unlockPeriodAction(formData: FormData) {
  const session = await requireUser();
  if (!canManageStudio(session)) redirect("/denied");
  const result = await unlockCalculationPeriod(session, String(formData.get("lockId") ?? ""));
  redirect(result.ok ? "/studio/equations?unlocked=1" : `/studio/equations?error=${encodeURIComponent(result.error)}`);
}

function rowFromLines(text: string) {
  const row: Record<string, string | null> = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    const index = trimmed.indexOf("=");
    if (index <= 0) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    row[key] = value === "" ? null : value;
  }
  return row;
}
