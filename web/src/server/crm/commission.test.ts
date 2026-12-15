import { expect, it } from "vitest";
import { draftEstimatedCommission, draftPayoutRate, draftTeamLeaderSplit } from "./commission";

it.each([
  ["0.8499", "0"],
  ["0.85", "0.50"],
  ["0.8999", "0.50"],
  ["0.90", "0.65"],
  ["0.9499", "0.65"],
  ["0.95", "0.80"],
  ["0.9999", "0.80"],
  ["1.00", "1.00"],
  ["1.0999", "1.00"],
  ["1.10", "1.25"],
  ["1.1999", "1.25"],
  ["1.20", "1.50"],
])("uses the source draft tier at achievement %s", (achievement, expected) => {
  expect(draftPayoutRate(achievement).toFixed(2)).toBe(Number(expected).toFixed(2));
});

it("computes the draft executive payout at 95% achievement", () => {
  const result = draftEstimatedCommission({
    approvedSales: "142500",
    approvedTarget: "150000",
    targetCommission: "5000",
  });
  expect(result?.achievement).toBe("0.9500");
  expect(result?.payoutRate).toBe("0.80");
  expect(result?.estimatedPayout).toBe("4000.00");
  expect(result?.policyState).toBe("draft");
});

it("computes the draft team-leader personal/team split example", () => {
  const result = draftTeamLeaderSplit({
    personalAchievement: "1",
    teamAchievement: "0.95",
    totalTargetCommission: "10000",
  });
  expect(result?.estimatedPayout).toBe("9000.00");
  expect(result?.policyState).toBe("draft");
});

it("gives a blank estimate, not 0, when the target is zero or an input is blank", () => {
  expect(draftEstimatedCommission({ approvedSales: "1000", approvedTarget: "0", targetCommission: "5000" })).toBeNull();
  expect(draftEstimatedCommission({ approvedSales: "1000", approvedTarget: "150000", targetCommission: null })).toBeNull();
  expect(draftEstimatedCommission({ approvedSales: "", approvedTarget: "150000", targetCommission: "5000" })).toBeNull();
});
