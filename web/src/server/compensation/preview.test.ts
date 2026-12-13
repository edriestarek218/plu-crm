import { describe, expect, it } from "vitest";
import { buildCommissionPreview } from "./preview";

const target = { id: "t1", targetType: "Revenue", targetValue: "150000", version: 2 };

describe("commission preview", () => {
  it("never reports a payable or paid amount", () => {
    const preview = buildCommissionPreview({ period: "2026-11", targets: [target], approvedSales: { total: "142500", invoices: 4, unassignedPeriod: 0 }, targetCommission: "5000" });
    expect(preview.lines.find((line) => line.status === "approved_payable")?.amount).toBeNull();
    expect(preview.lines.find((line) => line.status === "paid")?.amount).toBeNull();
    expect(preview.lines.find((line) => line.status === "estimated_draft")?.amount).toBe("4000.00");
    expect(preview.policyState).toBe("draft");
  });

  it("does not estimate without a target commission amount", () => {
    const preview = buildCommissionPreview({ period: "2026-11", targets: [target], approvedSales: { total: "142500", invoices: 4, unassignedPeriod: 0 }, targetCommission: null });
    expect(preview.lines.find((line) => line.status === "estimated_draft")?.amount).toBeNull();
    expect(preview.achievement).toBe("0.9500");
    expect(preview.missing.some((reason) => reason.includes("target commission"))).toBe(true);
  });

  it("reports missing targets, ambiguous targets and unassigned periods instead of guessing", () => {
    const none = buildCommissionPreview({ period: "2026-11", targets: [], approvedSales: { total: "0", invoices: 0, unassignedPeriod: 3 }, targetCommission: null });
    expect(none.target).toBeNull();
    expect(none.achievement).toBeNull();
    expect(none.missing.join(" ")).toMatch(/No approved individual sales target/);
    expect(none.missing.join(" ")).toMatch(/3 approved invoices have no reporting period/);
    const twice = buildCommissionPreview({ period: "2026-11", targets: [target, { ...target, id: "t2", targetType: "Sales value" }], approvedSales: { total: "1", invoices: 1, unassignedPeriod: 0 }, targetCommission: "5000" });
    expect(twice.target).toBeNull();
    expect(twice.lines.find((line) => line.status === "estimated_draft")?.amount).toBeNull();
  });
});
