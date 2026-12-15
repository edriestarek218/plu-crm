import { describe, expect, it } from "vitest";
import { EQUATIONS } from "./catalog";
import { attendanceScore, accuracyScore, handoverScore, highValueOrderCount, highValueRate } from "./sales";
import { clientExperienceScore, closureOnTime, eventAverageOrderValue, externalGrowthScore, selfGeneratedOpportunityScore } from "./events";
import { commissionableGp, gpPercent, invoiceMatchStatus, missingInvoiceCounts, payrollLabel, reconciliationDifference, verifiedRevenue } from "./finance";
import { daysOverdue, missingFollowUp } from "./followups";
import { attributionStatus, budgetAllocation, costPerLead, customerAcquisitionCost, deliverableExecutionRate, returnOnAdSpend } from "./marketing";
import { complianceTaskScore, flowerWasteRatio, quantityTaskScore } from "./operations";
import { partnerClosed, partnerClosureDueDate, realizedPartnerTotals } from "./partner";
import { commissionReconciliationGap, liveCommissionRate, liveSalesCommission, totalVariablePay } from "./payout";
import { monthEndLockReady, payrollCycle, postIncentiveMargin, postIncentiveNetProfit, profitabilityBand } from "./payroll";
import { percentOf, sum } from "./shared";
import { backendBonus, kpiCompleteness, needsOwnerApproval, targetAchievement, targetSumCheck, thresholdScore, weightedKpiScore } from "./targets";

// Each expectation uses the sheet's column-D example for that row.
describe("equations library (sheet examples)", () => {
  it("finance E10–E20", () => {
    expect([invoiceMatchStatus(0), invoiceMatchStatus(2), invoiceMatchStatus(1), invoiceMatchStatus(null)]).toEqual(["waiting", "mismatch_review", "matched", null]);
    expect(missingInvoiceCounts([...Array(8).fill("waiting"), "mismatch_review", "mismatch_review"])).toEqual({ waiting: 8, mismatch_review: 2 });
    expect([payrollLabel("2026-11-25"), payrollLabel("2026-11-26"), payrollLabel("2026-12-31"), payrollLabel("")]).toEqual(["2026-11", "2026-12", "2027-01", null]);
    expect(verifiedRevenue([{ amount: 1000, eligible: true, verified: true, completed: true }, { amount: 2000, eligible: true, verified: true, completed: true }, { amount: 900, eligible: true, verified: false, completed: true }])).toBe("3000.00");
    expect(commissionableGp([500, -100])).toBe("500.00");
    expect(commissionableGp([500, null])).toBeNull();
    expect(reconciliationDifference(5000, 4800)).toBe("200.00");
    expect(gpPercent(3000, 10000)).toBe("30.00");
    expect(gpPercent(3000, 0)).toBeNull();
  });

  it("flowers sales E24–E37", () => {
    expect(highValueOrderCount([8000, 10000, 12000, null])).toBe(2);
    expect(highValueRate(4, 20)).toBe("20.00");
    expect(accuracyScore(1, "1")).toBe(90);
    expect(accuracyScore(0, null)).toBe(120);
    expect(accuracyScore(1, "1", true)).toBe(0);
    expect(accuracyScore(null, null)).toBeNull();
    expect(attendanceScore(97)).toBe(100);
    expect(attendanceScore(89)).toBeNull();
    expect(handoverScore(95)).toBe(100);
    expect(handoverScore("")).toBeNull();
  });

  it("follow-ups E42–E43", () => {
    expect(daysOverdue("2026-11-10", "2026-11-13", false)).toBe(3);
    expect(daysOverdue("2026-11-10", "2026-11-09", false)).toBe(0);
    expect(daysOverdue("2026-11-10", "2026-11-13", true)).toBeNull();
    expect([missingFollowUp(true, null), missingFollowUp(true, "2026-11-10"), missingFollowUp(false, null)]).toEqual([true, false, false]);
  });

  it("events E45–E52", () => {
    expect(eventAverageOrderValue(120000, 4)).toBe("30000.00");
    expect(eventAverageOrderValue(120000, 0)).toBeNull();
    expect(selfGeneratedOpportunityScore(4, 2)).toBe(120);
    expect(selfGeneratedOpportunityScore(3, 0)).toBe(90);
    expect(externalGrowthScore(4)).toBe(100);
    expect(externalGrowthScore(9)).toBe(120);
    expect(externalGrowthScore(0)).toBeNull();
    expect(clientExperienceScore(80, 1, 0)).toBe(100);
    expect(clientExperienceScore(null, 1, 0)).toBeNull();
    expect([closureOnTime("2026-11-30", "2026-11-30"), closureOnTime("2026-12-01", "2026-11-30")]).toEqual([true, false]);
  });

  it("operations E58–E65", () => {
    expect(quantityTaskScore(12, 10)).toBe("1.00");
    expect(quantityTaskScore(9, 10)).toBe("0.90");
    expect([complianceTaskScore("correct"), complianceTaskScore("partial"), complianceTaskScore("not_completed"), complianceTaskScore("na")]).toEqual([1, 0.5, 0, null]);
    expect(flowerWasteRatio(500, 10000)).toBe("5.00");
    expect(flowerWasteRatio(500, null)).toBeNull();
  });

  it("marketing E66–E73", () => {
    expect(sum([1000, 2000])).toBe("3000.00");
    expect(costPerLead(4000, 20)).toBe("200.00");
    expect(customerAcquisitionCost(4000, 5)).toBe("800.00");
    expect(returnOnAdSpend(15000, 5000)).toBe("3.00");
    expect(deliverableExecutionRate(8, 10)).toBe("80.00");
    expect(budgetAllocation(20000, 30)).toBe("6000.00");
    expect(attributionStatus({ crmReportedSource: "Instagram" })).toBe("crm_reported");
    expect(attributionStatus({ crmReportedSource: "Instagram", verifiedPaidEvidence: true, conflictingEvidence: true })).toBe("evidence_conflict");
    expect(attributionStatus({})).toBe("unattributed");
  });

  it("partner E74–E76", () => {
    const done = { coordination: true, finance: true, warehouse: true, reconciliation: true };
    expect([partnerClosed(done, false), partnerClosed(done, true), partnerClosed({ ...done, warehouse: false }, false)]).toEqual([true, false, false]);
    expect(partnerClosureDueDate("2026-11-14")).toBe("2026-11-30");
    expect(partnerClosureDueDate("2028-02-03")).toBe("2028-02-29");
    expect(realizedPartnerTotals([{ revenue: 8000, grossProfit: 2500 }, { revenue: 2000, grossProfit: 500 }])).toEqual({ revenue: "10000.00", grossProfit: "3000.00" });
  });

  it("targets and KPI E77–E88", () => {
    expect(targetAchievement(90000, 100000)).toBe("90.00");
    expect(percentOf(600000, 750000)).toBe("80.00");
    expect(targetSumCheck([400000, 500000], 750000)).toBe("150000.00");
    expect(weightedKpiScore([{ score: 100, weightPercent: 60 }, { score: 80, weightPercent: 40 }])).toBe("92.00");
    expect(weightedKpiScore([{ score: 100, weightPercent: 60 }, { score: null, weightPercent: 40 }])).toBeNull();
    expect(thresholdScore(95, [{ score: 70, atLeast: 80 }, { score: 100, atLeast: 95 }, { score: 120, atLeast: 105 }])).toBe(100);
    expect(thresholdScore(50, [{ score: 70, atLeast: 80 }])).toBeNull();
    expect([needsOwnerApproval(110), needsOwnerApproval(100), needsOwnerApproval(null)]).toEqual([true, false, false]);
    expect(kpiCompleteness(6, 8)).toBe("75.00");
    expect(backendBonus(1500, "0.9")).toBe("1350.00");
  });

  it("commission and payroll E89–E106", () => {
    expect(liveCommissionRate("flowers", 100)).toBe("0.80");
    expect(liveCommissionRate("events", 100)).toBe("1.25");
    expect(liveCommissionRate("flowers", 79.99)).toBe("0.00");
    expect(liveCommissionRate("flowers", null)).toBeNull();
    expect(liveSalesCommission(100000, "0.80")).toBe("800.00");
    expect(totalVariablePay(800, 500)).toBe("1300.00");
    expect(commissionReconciliationGap(100000, 95000)).toBe("5000.00");
    expect(payrollCycle("2026-11")).toEqual({ from: "2026-10-26", to: "2026-11-25" });
    expect(payrollCycle("2026-10")).toEqual({ from: "2026-10-01", to: "2026-10-25" });
    expect(payrollCycle("2027-01")).toEqual({ from: "2026-12-26", to: "2027-01-25" });
    expect(monthEndLockReady({ managerSignoff: true, financeVerified: true, ownerApproved: false })).toBe(false);
    expect(postIncentiveNetProfit(100000, 15000)).toBe("85000.00");
    expect(postIncentiveMargin(85000, 1000000)).toBe("8.50");
    expect([profitabilityBand(8.5), profitabilityBand(7.5), profitabilityBand(6), profitabilityBand(null)]).toEqual(["at_or_above_8", "between_7_and_8", "below_7", null]);
  });

  it("catalogs every sheet row E5–E107 exactly once", () => {
    expect(EQUATIONS.map((row) => row.row)).toEqual(Array.from({ length: 103 }, (_, index) => index + 5));
  });
});
