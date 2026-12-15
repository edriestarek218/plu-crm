"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { archiveStage, reorderStages, savePipeline, saveStage } from "@/server/crm/pipelines";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "");
}

function back(pipelineId: string, result: { ok: boolean; error?: string }) {
  const base = `/crm/pipeline/settings${pipelineId ? `?pipeline=${pipelineId}` : ""}`;
  const join = base.includes("?") ? "&" : "?";
  redirect(result.ok ? `${base}${join}saved=1` : `${base}${join}error=${encodeURIComponent(result.error ?? "Not saved.")}`);
}

export async function savePipelineAction(formData: FormData) {
  const session = await requireUser();
  const result = await savePipeline(session, { id: text(formData, "id") || undefined, key: text(formData, "key"), name: text(formData, "name"), nameAr: text(formData, "nameAr"), departmentId: text(formData, "departmentId") || null });
  back(result.ok ? result.id : text(formData, "id"), result);
}

export async function saveStageAction(formData: FormData) {
  const session = await requireUser();
  const pipelineId = text(formData, "pipelineId");
  back(pipelineId, await saveStage(session, {
    id: text(formData, "id") || undefined,
    pipelineId,
    key: text(formData, "key"),
    name: text(formData, "name"),
    nameAr: text(formData, "nameAr"),
    kind: text(formData, "kind"),
    probability: text(formData, "probability"),
  }));
}

export async function moveStageAction(formData: FormData) {
  const session = await requireUser();
  const pipelineId = text(formData, "pipelineId");
  const order = text(formData, "order").split(",").filter(Boolean);
  const index = order.indexOf(text(formData, "id"));
  const target = index + (text(formData, "direction") === "up" ? -1 : 1);
  if (index < 0 || target < 0 || target >= order.length) return back(pipelineId, { ok: true });
  [order[index], order[target]] = [order[target], order[index]];
  back(pipelineId, await reorderStages(session, pipelineId, order));
}

export async function archiveStageAction(formData: FormData) {
  const session = await requireUser();
  back(text(formData, "pipelineId"), await archiveStage(session, text(formData, "id")));
}
