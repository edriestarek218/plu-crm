import { describe, expect, it } from "vitest";
import {
  acceptanceBackendMultiplier,
  calculateAcceptancePayroll,
  calculateCompanyGateStatus,
  calculateLivePayroll,
  chocolateBoxesTraysRevenue,
  chocolateLineTotal,
} from "./engine";

describe("EQ-PAY live formulas", () => {
  it("leaves final pay blank until salary, lock, and incentive are present", () => {
    const missingSalary = calculateLivePayroll({
      employeeName: "Radwa",
      salaryPayable: null,
      approvedAdditions: 500,
      approvedDeductions: 250,
      salesVariablePay: 0,
      backendBonus: 1500,
      monthLocked: "Yes",
      incentiveVerified: "Yes",
      transferDate: null,
      transferReference: "",
    });
    expect(missingSalary.finalPayroll).toBeNull();
    expect(missingSalary.ownerApproval).toBe("");
    expect(missingSalary.payrollStatus).toBe("SALARY PAYABLE MISSING");

    const unlocked = calculateLivePayroll({
      employeeName: "Radwa",
      salaryPayable: 12000,
      approvedAdditions: 500,
      approvedDeductions: 250,
      salesVariablePay: 0,
      backendBonus: 1500,
      monthLocked: "No",
      incentiveVerified: "Yes",
      transferDate: null,
      transferReference: "",
    });
    expect(unlocked.finalPayroll).toBeNull();
    expect(unlocked.ownerApproval).toBe("Yes");
    expect(unlocked.payrollStatus).toBe("MONTH NOT LOCKED");
  });

  it("computes MAX(0, N(salary)+N(add)-N(ded)+N(var)+N(bonus)) without ROUND", () => {
    const ready = calculateLivePayroll({
      employeeName: "Radwa",
      salaryPayable: 12000,
      approvedAdditions: 500,
      approvedDeductions: 250,
      salesVariablePay: null,
      backendBonus: 1500,
      monthLocked: "Yes",
      incentiveVerified: "Yes",
      transferDate: null,
      transferReference: "",
    });
    expect(ready.finalPayroll).toBe("13750");
    expect(ready.payrollStatus).toBe("APPROVED - NOT TRANSFERRED");
  });

  it("floors negative totals at zero", () => {
    const negative = calculateLivePayroll({
      employeeName: "Radwa",
      salaryPayable: 100,
      approvedAdditions: 0,
      approvedDeductions: 500,
      salesVariablePay: 0,
      backendBonus: 0,
      monthLocked: "Yes",
      incentiveVerified: "Yes",
      transferDate: "2026-10-12",
      transferReference: "TEST-TRANSFER-001",
    });
    expect(negative.finalPayroll).toBe("0");
    expect(negative.payrollStatus).toBe("TRANSFER RECORDED");
  });
});

describe("Acceptance payroll formulas (D17 conflict documented)", () => {
  it("requires explicit owner approval and rounds to 2 decimals", () => {
    const awaiting = calculateAcceptancePayroll({
      salaryPayable: 12000,
      additions: 500,
      deductions: 250,
      salesVariable: 0,
      backendBonus: 1500,
      monthLocked: "Yes",
      incentiveVerified: "Yes",
      ownerApproval: "No",
      transferDate: null,
      transferReference: null,
    });
    expect(awaiting.finalPayable).toBeNull();
    expect(awaiting.status).toBe("PENDING OWNER PAYROLL APPROVAL");

    // KPI 0.95 → multiplier 0.9 → bonus 1350; final = 12000+500-250+0+1350 = 13600.00
    expect(acceptanceBackendMultiplier(0.95)).toBe(0.9);
    const recorded = calculateAcceptancePayroll({
      salaryPayable: 12000,
      additions: 500,
      deductions: 250,
      salesVariable: 0,
      backendBonus: acceptanceBackendMultiplier(0.95) * 1500,
      monthLocked: "Yes",
      incentiveVerified: "Yes",
      ownerApproval: "Yes",
      transferDate: "2026-10-12",
      transferReference: "TEST-TRANSFER-001",
    });
    expect(recorded.finalPayable).toBe("13600.00");
    expect(recorded.status).toBe("TRANSFER RECORDED");
  });

  it("covers the six backend payroll acceptance statuses", () => {
    const cases = [
      ["No", "Yes", "Yes", null, null, "MONTH NOT LOCKED"],
      ["Yes", "No", "Yes", null, null, "INCENTIVE NOT VERIFIED"],
      ["Yes", "Yes", "No", null, null, "PENDING OWNER PAYROLL APPROVAL"],
      ["Yes", "Yes", "Yes", null, null, "APPROVED - NOT TRANSFERRED"],
      ["Yes", "Yes", "Yes", "2026-10-12", null, "TRANSFER REFERENCE MISSING"],
      ["Yes", "Yes", "Yes", "2026-10-12", "TEST-TRANSFER-001", "TRANSFER RECORDED"],
    ] as const;
    for (const [locked, verified, approval, transferDate, transferReference, expected] of cases) {
      const result = calculateAcceptancePayroll({
        salaryPayable: 12000,
        additions: 500,
        deductions: 250,
        salesVariable: 0,
        backendBonus: 1500,
        monthLocked: locked,
        incentiveVerified: verified,
        ownerApproval: approval,
        transferDate,
        transferReference,
      });
      expect(result.status).toBe(expected);
    }
  });
});

describe("Full company acceptance gates", () => {
  it("blocks sales when finance gate is missing", () => {
    expect(
      calculateCompanyGateStatus({
        stage: "Sales",
        managerGate: "Yes",
        financeGate: "No",
        monthLocked: "Yes",
        incentiveVerified: "Yes",
        ownerApproval: "Yes",
      }),
    ).toBe("FINANCE VERIFICATION MISSING");
  });

  it("blocks payroll when owner approval is missing", () => {
    expect(
      calculateCompanyGateStatus({
        stage: "Production",
        managerGate: "Yes",
        financeGate: "Yes",
        monthLocked: "Yes",
        incentiveVerified: "Yes",
        ownerApproval: "No",
      }),
    ).toBe("PENDING OWNER APPROVAL");
  });
});

describe("Chocolate line equations", () => {
  it("multiplies quantity by net sales when both exist", () => {
    expect(chocolateLineTotal(2, 250)).toBe("500");
    expect(chocolateLineTotal(null, 250)).toBeNull();
  });

  it("applies English box|tray regex only", () => {
    expect(chocolateBoxesTraysRevenue("Gift Box Large", 2, 250)).toBe("500");
    expect(chocolateBoxesTraysRevenue("Assorted Tray", 1, 100)).toBe("100");
    expect(chocolateBoxesTraysRevenue("Bar Set", 2, 250)).toBe("0");
    expect(chocolateBoxesTraysRevenue("Gift Box", null, 250)).toBeNull();
  });
});
