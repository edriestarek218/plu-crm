"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { cancelExchangePreview, confirmExchangeImport, saveExchangeProfile, stageExchangeImport } from "@/server/exchange/service";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

export async function saveProfileAction(formData: FormData) {
  const session = await requireUser();
  const mappings = [...formData.keys()]
    .filter((key) => key.startsWith("header:"))
    .map((key) => ({ fieldKey: key.slice("header:".length), sourceHeader: String(formData.get(key) ?? ""), required: formData.get(`required:${key.slice(7)}`) === "on" }));
  const result = await saveExchangeProfile(session, {
    name: String(formData.get("name") ?? ""),
    sourceLabel: String(formData.get("sourceLabel") ?? ""),
    fileFormat: formData.get("fileFormat") === "csv" ? "csv" : "xlsx",
    datasetKey: ["customer", "contact", "lead", "task", "follow_up", "sales_invoice", "chocolate_sales_line", "expected_invoice", "external_order_ref"].includes(String(formData.get("datasetKey") ?? "")) ? String(formData.get("datasetKey")) : "sales_invoice",
    headerRow: Number(formData.get("headerRow") ?? 1),
    worksheet: String(formData.get("worksheet") ?? ""),
    identityFields: String(formData.get("datasetKey") ?? "sales_invoice") === "sales_invoice"
      ? ["department", "invoice_number"]
      : String(formData.get("identity") ?? "id").split(",").filter(Boolean),
    defaults: { department: String(formData.get("defaultDepartment") ?? "") },
    importMode: formData.get("importMode") === "create" ? "create" : formData.get("importMode") === "update" ? "update" : "upsert",
    mappings,
  });
  if (!result.ok) redirect(`/exchange/profiles?error=${encodeURIComponent(result.error)}`);
  redirect("/exchange/profiles?saved=1");
}

export async function stageImportAction(formData: FormData) {
  const session = await requireUser();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/exchange/import?error=Choose%20a%20file");
  const result = await stageExchangeImport(session, String(formData.get("profileId") ?? ""), file.name, Buffer.from(await file.arrayBuffer()));
  if (!result.ok) redirect(`/exchange/import?error=${encodeURIComponent(result.error)}`);
  redirect(`/exchange/import?job=${result.jobId}`);
}

export async function cancelImportAction(formData: FormData) {
  const session = await requireUser();
  const jobId = String(formData.get("jobId") ?? "");
  const result = await cancelExchangePreview(session, jobId);
  if (!result.ok) redirect(`/exchange/import?job=${jobId}&error=${encodeURIComponent(result.error)}`);
  redirect("/exchange/import?cancelled=1");
}

export async function confirmImportAction(formData: FormData) {
  const session = await requireUser();
  const jobId = String(formData.get("jobId") ?? "");
  const result = await confirmExchangeImport(session, jobId);
  if (!result.ok) redirect(`/exchange/import?job=${jobId}&error=${encodeURIComponent(result.error)}`);
  redirect(`/exchange/history?committed=${result.rows}`);
}
