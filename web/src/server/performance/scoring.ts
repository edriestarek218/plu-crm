import Decimal from "decimal.js";

export type Measurement = {
  value: string | null;
  numerator: string | null;
  denominator: string | null;
  unit: "percent" | "count" | "currency";
  note: string;
};

export type ScoreItemInput = {
  key: string;
  label: string;
  weight: string;
  metricKey: string | null;
  targetValue: string | null;
  measurement: Measurement | null;
};

export type ScoredItem = ScoreItemInput & {
  state: "scored" | "manual" | "no_data" | "no_target";
  achievement: string | null;
  contribution: string | null;
  reason: string;
};

export type Scorecard = {
  items: ScoredItem[];
  totalWeight: string;
  measuredWeight: string;
  coverage: string;
  score: string | null;
  cap: string | null;
  official: boolean;
  reasons: string[];
};

/**
 * Weighted scorecard over the items that can actually be measured.
 * An item counts only when its metric produced a value and an approved target exists;
 * item achievement is capped at 100% so a scorecard never exceeds full marks.
 * No value is ever assumed for a manual or unmeasured item.
 */
export function scoreCard(items: ScoreItemInput[], options: { setStatus: string; cap?: string | null } = { setStatus: "draft" }): Scorecard {
  let total = new Decimal(0);
  let measured = new Decimal(0);
  let weighted = new Decimal(0);
  const scored: ScoredItem[] = items.map((item) => {
    const weight = new Decimal(item.weight);
    total = total.plus(weight);
    if (!item.metricKey) return { ...item, state: "manual", achievement: null, contribution: null, reason: "Not measurable from CRM records. Needs a manager rating or an external source." };
    if (!item.measurement || item.measurement.value === null) return { ...item, state: "no_data", achievement: null, contribution: null, reason: item.measurement?.note || "No records for this period." };
    if (item.targetValue === null || new Decimal(item.targetValue).lte(0)) return { ...item, state: "no_target", achievement: null, contribution: null, reason: "No approved target for this item." };
    const achievement = Decimal.min(new Decimal(item.measurement.value).div(item.targetValue), 1);
    measured = measured.plus(weight);
    const contribution = achievement.mul(weight);
    weighted = weighted.plus(contribution);
    return { ...item, state: "scored", achievement: achievement.toFixed(4), contribution: contribution.toFixed(4), reason: "" };
  });
  const reasons: string[] = [];
  const official = options.setStatus === "active";
  if (!official) reasons.push(`This KPI set is ${options.setStatus.replace("_", " ")}. Scores are a preview and are not official or payable.`);
  if (!total.eq(100)) reasons.push(`Item weights add up to ${total.toFixed(2)}%, not 100%.`);
  const raw = measured.gt(0) ? weighted.div(measured).mul(100) : null;
  const cap = options.cap ?? null;
  const score = raw === null ? null : cap === null ? raw : Decimal.min(raw, new Decimal(cap));
  if (raw === null) reasons.push("No item could be scored, so no score is shown.");
  else if (measured.lt(total)) reasons.push(`The score covers ${measured.toFixed(2)}% of ${total.toFixed(2)}% weight. Unmeasured items are excluded, not assumed.`);
  if (cap !== null && raw !== null && raw.gt(cap)) reasons.push(`Capped at ${cap}% by verified operational incidents.`);
  return {
    items: scored,
    totalWeight: total.toFixed(4),
    measuredWeight: measured.toFixed(4),
    coverage: total.gt(0) ? measured.div(total).mul(100).toFixed(2) : "0.00",
    score: score === null ? null : score.toFixed(2),
    cap,
    official,
    reasons,
  };
}

/** Operations KPI cap from the incident log: Major → 70%, Critical → 0%, otherwise 100%, only when preventable and substantiated. */
export function incidentCap(severity: string, preventable: boolean | null, substantiated: boolean | null) {
  if (preventable !== true || substantiated !== true) return null;
  if (severity === "Major") return "70";
  if (severity === "Critical") return "0";
  return "100";
}

/** Counts as a KPI exception only when preventable, substantiated and verified by a manager. */
export function countsAsException(preventable: boolean | null, substantiated: boolean | null, verified: boolean) {
  return preventable === true && substantiated === true && verified;
}

export type DateChangeInput = {
  conflicts: number;
  approved: boolean | null;
  calendarUpdated: boolean;
  requestedDate: string;
  finalDate: string | null;
};

/** Mirrors the Event Date Change Control sheet's availability and status columns. */
export function dateChangeStatus(input: DateChangeInput) {
  const availability = input.conflicts === 0 ? "AVAILABLE" : "CONFLICT — DO NOT CONFIRM";
  let status: string;
  if (input.conflicts > 0) status = "BLOCKED — DATE CONFLICT";
  else if (input.approved === false) status = "REJECTED — NO FURTHER ACTION";
  else if (input.approved === true && input.calendarUpdated && input.finalDate === input.requestedDate) status = "CONFIRMED";
  else if (input.approved === null) status = "ACTION REQUIRED — REVIEW DATE CHANGE";
  else status = "PENDING — NOT CONFIRMED";
  return { availability, status };
}

export function periodRange(period: string) {
  const [year, month] = period.split("-").map(Number);
  const start = `${year}-${String(month).padStart(2, "0")}-01`;
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  return { start, end: next };
}

export function percent(numerator: number, denominator: number): Measurement {
  if (denominator === 0) return { value: null, numerator: "0", denominator: "0", unit: "percent", note: "No records for this period." };
  return { value: new Decimal(numerator).div(denominator).mul(100).toFixed(2), numerator: String(numerator), denominator: String(denominator), unit: "percent", note: "" };
}
