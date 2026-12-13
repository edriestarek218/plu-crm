"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { decideDateChange, recordIncident, requestDateChange, verifyIncident } from "@/server/operations/control";
import { loadDraftKpiSets, newKpiVersion, recordScorecardSnapshot, reviewScorecardSnapshot, transitionKpiSet, updateKpiItem } from "@/server/performance/kpis";

async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

function text(formData: FormData, key: string) {
  return String(formData.get(key) ?? "");
}

function back(path: string, result: { ok: boolean; error?: string }, saved = "1") {
  const join = path.includes("?") ? "&" : "?";
  redirect(result.ok ? `${path}${join}saved=${saved}` : `${path}${join}error=${encodeURIComponent(result.error ?? "Forbidden")}`);
}

export async function loadDraftKpisAction() {
  const session = await requireUser();
  const result = await loadDraftKpiSets(session);
  back("/performance/kpis", result, result.ok ? String(result.created) : "0");
}

export async function updateKpiItemAction(formData: FormData) {
  const session = await requireUser();
  const setId = text(formData, "setId");
  const result = await updateKpiItem(session, {
    setId,
    itemId: text(formData, "itemId"),
    label: text(formData, "label"),
    weight: text(formData, "weight"),
    targetValue: text(formData, "targetValue"),
    metricKey: text(formData, "metricKey"),
  });
  back(`/performance/kpis/${setId}`, result);
}

export async function transitionKpiAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  const result = await transitionKpiSet(session, { id, to: text(formData, "to"), note: text(formData, "note"), expectedVersion: Number(text(formData, "expectedVersion")) });
  back(`/performance/kpis/${id}`, result);
}

export async function newKpiVersionAction(formData: FormData) {
  const session = await requireUser();
  const id = text(formData, "id");
  const result = await newKpiVersion(session, id);
  back(`/performance/kpis/${result.ok ? result.id : id}`, result);
}

export async function recordSnapshotAction(formData: FormData) {
  const session = await requireUser();
  const employeeId = text(formData, "employeeId");
  const period = text(formData, "period");
  const result = await recordScorecardSnapshot(session, { employeeId, period });
  back(`/performance/${employeeId}?period=${period}`, result);
}

export async function reviewSnapshotAction(formData: FormData) {
  const session = await requireUser();
  const employeeId = text(formData, "employeeId");
  const result = await reviewScorecardSnapshot(session, { id: text(formData, "id"), note: text(formData, "note") });
  back(`/performance/${employeeId}`, result);
}

export async function recordIncidentAction(formData: FormData) {
  const session = await requireUser();
  const result = await recordIncident(session, {
    incidentDate: text(formData, "incidentDate"),
    leadRef: text(formData, "leadRef"),
    department: text(formData, "department"),
    responsibleEmployeeId: text(formData, "responsibleEmployeeId"),
    incidentType: text(formData, "incidentType"),
    severity: text(formData, "severity"),
    preventable: text(formData, "preventable"),
    substantiated: text(formData, "substantiated"),
    clientComplaint: text(formData, "clientComplaint"),
    financialImpact: text(formData, "financialImpact"),
    notes: text(formData, "notes"),
  });
  back("/operations/incidents", result);
}

export async function verifyIncidentAction(formData: FormData) {
  const session = await requireUser();
  const result = await verifyIncident(session, { id: text(formData, "id"), expectedVersion: Number(text(formData, "expectedVersion")), verified: text(formData, "verified") === "yes", note: text(formData, "note") });
  back("/operations/incidents", result);
}

export async function requestDateChangeAction(formData: FormData) {
  const session = await requireUser();
  const result = await requestDateChange(session, {
    leadRef: text(formData, "leadRef"),
    department: text(formData, "department"),
    currentEventDate: text(formData, "currentEventDate"),
    requestedDate: text(formData, "requestedDate"),
    clientEvidence: text(formData, "clientEvidence"),
    notes: text(formData, "notes"),
  });
  back("/operations/date-changes", result);
}

export async function decideDateChangeAction(formData: FormData) {
  const session = await requireUser();
  const result = await decideDateChange(session, {
    id: text(formData, "id"),
    expectedVersion: Number(text(formData, "expectedVersion")),
    approved: text(formData, "approved") === "yes",
    calendarUpdated: text(formData, "calendarUpdated") === "yes",
    finalDate: text(formData, "finalDate"),
    note: text(formData, "note"),
  });
  back("/operations/date-changes", result);
}
