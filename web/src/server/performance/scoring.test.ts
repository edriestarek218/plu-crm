import { describe, expect, it } from "vitest";
import { countsAsException, dateChangeStatus, incidentCap, periodRange, scoreCard } from "./scoring";

const measured = (value: string | null) => ({ value, numerator: null, denominator: null, unit: "percent" as const, note: value === null ? "No records" : "" });

describe("scoreCard", () => {
  it("scores only measurable items with approved targets and reports coverage", () => {
    const card = scoreCard([
      { key: "a", label: "A", weight: "50", metricKey: "followup_compliance", targetValue: "80", measurement: measured("40") },
      { key: "b", label: "B", weight: "30", metricKey: null, targetValue: null, measurement: null },
      { key: "c", label: "C", weight: "20", metricKey: "conversion_rate", targetValue: null, measurement: measured("10") },
    ], { setStatus: "active" });
    expect(card.score).toBe("50.00");
    expect(card.measuredWeight).toBe("50.0000");
    expect(card.coverage).toBe("50.00");
    expect(card.items.map((item) => item.state)).toEqual(["scored", "manual", "no_target"]);
    expect(card.official).toBe(true);
  });

  it("caps each item at full marks and never invents a score", () => {
    const over = scoreCard([{ key: "a", label: "A", weight: "100", metricKey: "individual_target", targetValue: "100", measurement: measured("150") }], { setStatus: "active" });
    expect(over.score).toBe("100.00");
    const empty = scoreCard([{ key: "a", label: "A", weight: "100", metricKey: "individual_target", targetValue: "100", measurement: measured(null) }], { setStatus: "draft" });
    expect(empty.score).toBeNull();
    expect(empty.official).toBe(false);
    expect(empty.reasons.join(" ")).toMatch(/preview/);
  });

  it("applies an operations cap", () => {
    const card = scoreCard([{ key: "a", label: "A", weight: "100", metricKey: "task_completion", targetValue: "50", measurement: measured("50") }], { setStatus: "active", cap: "70" });
    expect(card.score).toBe("70.00");
  });
});

describe("workbook control rules", () => {
  it("matches the incident log cap and exception columns", () => {
    expect(incidentCap("Minor", true, true)).toBe("100");
    expect(incidentCap("Major", true, true)).toBe("70");
    expect(incidentCap("Critical", true, true)).toBe("0");
    expect(incidentCap("Critical", false, true)).toBeNull();
    expect(incidentCap("Major", true, null)).toBeNull();
    expect(countsAsException(true, true, false)).toBe(false);
    expect(countsAsException(true, true, true)).toBe(true);
  });

  it("matches the date change status column", () => {
    const base = { conflicts: 0, approved: true, calendarUpdated: true, requestedDate: "2030-01-02", finalDate: "2030-01-02" };
    expect(dateChangeStatus(base)).toEqual({ availability: "AVAILABLE", status: "CONFIRMED" });
    expect(dateChangeStatus({ ...base, conflicts: 1 }).status).toBe("BLOCKED — DATE CONFLICT");
    expect(dateChangeStatus({ ...base, finalDate: "2030-01-03" }).status).toBe("PENDING — NOT CONFIRMED");
    expect(dateChangeStatus({ ...base, approved: false }).status).toBe("REJECTED — NO FURTHER ACTION");
    expect(dateChangeStatus({ ...base, approved: null }).status).toBe("ACTION REQUIRED — REVIEW DATE CHANGE");
  });

  it("builds month ranges across a year end", () => {
    expect(periodRange("2026-12")).toEqual({ start: "2026-12-01", end: "2027-01-01" });
  });
});
