import { describe, expect, it } from "vitest";
import { draftCommission, draftCommissionMultiplier, leaderSplitCommission } from "./commission";

describe("draft JD commission (E92–E94)", () => {
  it("E92 maps 95% achievement to 80%", () => {
    expect(draftCommissionMultiplier("0.95")).toBe("0.80");
    expect(draftCommissionMultiplier("0.8499")).toBe("0.00");
    expect(draftCommissionMultiplier("1.2")).toBe("1.50");
  });

  it("E93 is target commission × multiplier: 5,000 × 80% = 4,000", () => {
    expect(draftCommission("5000", "0.80")).toBe("4000.00");
  });

  it("E94 splits personal 4,000 and team 6,000 into 5,000", () => {
    expect(leaderSplitCommission("4000", "6000")).toBe("5000.00");
  });

  it("returns blank, not 0, for blank inputs", () => {
    expect(draftCommissionMultiplier(null)).toBeNull();
    expect(draftCommissionMultiplier("")).toBeNull();
    expect(draftCommission(null, "0.80")).toBeNull();
    expect(draftCommission("5000", null)).toBeNull();
    expect(leaderSplitCommission("4000", null)).toBeNull();
  });
});
