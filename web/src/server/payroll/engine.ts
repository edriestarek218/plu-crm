import Decimal from "decimal.js";

export type PayrollMoneyInput = string | number | null | undefined;

export type LivePayrollInputs = {
  employeeName: string | null | undefined;
  salaryPayable: PayrollMoneyInput;
  approvedAdditions: PayrollMoneyInput;
  approvedDeductions: PayrollMoneyInput;
  salesVariablePay: PayrollMoneyInput;
  backendBonus: PayrollMoneyInput;
  monthLocked: string | null | undefined;
  incentiveVerified: string | null | undefined;
  transferDate: string | null | undefined;
  transferReference: string | null | undefined;
};

export type LivePayrollResult = {
  ownerApproval: string;
  finalPayroll: string | null;
  payrollStatus: string;
  formulaSet: "EQ-PAY-LIVE";
};

/** N() from Excel: blank/null → 0; otherwise numeric. */
export function excelN(value: PayrollMoneyInput): Decimal {
  if (value === null || value === undefined || value === "") return new Decimal(0);
  return new Decimal(value);
}

function isBlank(value: unknown) {
  return value === null || value === undefined || String(value).trim() === "";
}

function isYes(value: string | null | undefined) {
  return String(value ?? "").trim() === "Yes";
}

/**
 * EQ-PAY-003 live: owner approval becomes Yes when salary payable is entered.
 * This is not a separate owner decision gate.
 */
export function liveOwnerApproval(employeeName: string | null | undefined, salaryPayable: PayrollMoneyInput) {
  if (isBlank(employeeName)) return "";
  return isBlank(salaryPayable) ? "" : "Yes";
}

/**
 * EQ-PAY-002 live final payroll.
 * Blank employee or blank salary → blank.
 * Month lock or incentive verified not exactly Yes → blank.
 * Else MAX(0, N(salary)+N(additions)-N(deductions)+N(variable)+N(bonus)).
 * Owner approval is not an input.
 */
export function liveFinalPayroll(input: LivePayrollInputs): string | null {
  if (isBlank(input.employeeName) || isBlank(input.salaryPayable)) return null;
  if (!isYes(input.monthLocked) || !isYes(input.incentiveVerified)) return null;
  const total = excelN(input.salaryPayable)
    .plus(excelN(input.approvedAdditions))
    .minus(excelN(input.approvedDeductions))
    .plus(excelN(input.salesVariablePay))
    .plus(excelN(input.backendBonus));
  return Decimal.max(0, total).toFixed();
}

/**
 * EQ-PAY-004 live payroll status. No owner-approval branch (D17 conflict with acceptance sheet).
 */
export function livePayrollStatus(input: LivePayrollInputs, finalPayroll: string | null): string {
  if (isBlank(input.employeeName)) return "";
  if (isBlank(input.salaryPayable)) return "SALARY PAYABLE MISSING";
  if (!isYes(input.monthLocked)) return "MONTH NOT LOCKED";
  if (!isYes(input.incentiveVerified)) return "INCENTIVE NOT VERIFIED";
  if (finalPayroll === null || finalPayroll === "") return "CALCULATION INCOMPLETE";
  if (isBlank(input.transferDate)) return "APPROVED - NOT TRANSFERRED";
  if (isBlank(input.transferReference)) return "TRANSFER REFERENCE MISSING";
  return "TRANSFER RECORDED";
}

export function calculateLivePayroll(input: LivePayrollInputs): LivePayrollResult {
  const ownerApproval = liveOwnerApproval(input.employeeName, input.salaryPayable);
  const finalPayroll = liveFinalPayroll(input);
  return {
    ownerApproval,
    finalPayroll,
    payrollStatus: livePayrollStatus(input, finalPayroll),
    formulaSet: "EQ-PAY-LIVE",
  };
}

/** Acceptance-test backend bonus multiplier bands (not used by live Owner Payroll sheet). */
export function acceptanceBackendMultiplier(kpiScoreRatio: number): number {
  if (kpiScoreRatio < 0.7) return 0;
  if (kpiScoreRatio < 0.8) return 0.5;
  if (kpiScoreRatio < 0.9) return 0.75;
  if (kpiScoreRatio < 1.0) return 0.9;
  if (kpiScoreRatio < 1.1) return 1.0;
  if (kpiScoreRatio < 1.2) return 1.1;
  return 1.2;
}

export type AcceptancePayrollInputs = {
  salaryPayable: PayrollMoneyInput;
  additions: PayrollMoneyInput;
  deductions: PayrollMoneyInput;
  salesVariable: PayrollMoneyInput;
  backendBonus: PayrollMoneyInput;
  monthLocked: string;
  incentiveVerified: string;
  ownerApproval: string;
  transferDate: string | null | undefined;
  transferReference: string | null | undefined;
};

/**
 * Acceptance Test — Backend Payro formulas.
 * Requires explicit owner approval and uses ROUND(..., 2).
 * Documented conflict with live EQ-PAY-002/003/004 (D17).
 */
export function calculateAcceptancePayroll(input: AcceptancePayrollInputs) {
  const gatesOk =
    !isBlank(input.salaryPayable) &&
    isYes(input.monthLocked) &&
    isYes(input.incentiveVerified) &&
    isYes(input.ownerApproval);
  const finalPayable = gatesOk
    ? excelN(input.salaryPayable)
        .plus(excelN(input.additions))
        .minus(excelN(input.deductions))
        .plus(excelN(input.salesVariable))
        .plus(excelN(input.backendBonus))
        .toDecimalPlaces(2)
        .toFixed(2)
    : null;

  let status = "";
  if (isBlank(input.salaryPayable)) status = "SALARY PAYABLE MISSING";
  else if (!isYes(input.monthLocked)) status = "MONTH NOT LOCKED";
  else if (!isYes(input.incentiveVerified)) status = "INCENTIVE NOT VERIFIED";
  else if (!isYes(input.ownerApproval)) status = "PENDING OWNER PAYROLL APPROVAL";
  else if (finalPayable === null) status = "CALCULATION INCOMPLETE";
  else if (isBlank(input.transferDate)) status = "APPROVED - NOT TRANSFERRED";
  else if (isBlank(input.transferReference)) status = "TRANSFER REFERENCE MISSING";
  else status = "TRANSFER RECORDED";

  return { finalPayable, status, formulaSet: "EQ-PAY-ACCEPTANCE" as const };
}

export type CompanyGateInputs = {
  stage: string;
  managerGate: string;
  financeGate: string;
  monthLocked: string;
  incentiveVerified: string;
  ownerApproval: string;
};

/** Acceptance Test — Full Company gate status (synthetic). */
export function calculateCompanyGateStatus(input: CompanyGateInputs): string {
  const stage = input.stage.trim();
  if (stage === "Finance") {
    if (!isYes(input.financeGate)) return "FINANCE KPI EVIDENCE MISSING";
    if (!isYes(input.monthLocked)) return "MONTH NOT LOCKED";
    if (!isYes(input.incentiveVerified)) return "INCENTIVE NOT VERIFIED";
    if (!isYes(input.ownerApproval)) return "PENDING OWNER APPROVAL";
    return "READY FOR PAYROLL";
  }
  if (stage === "Media") {
    if (!isYes(input.managerGate)) return "TECHNICAL REVIEW MISSING";
    if (!isYes(input.financeGate)) return "EVIDENCE MISSING";
    if (!isYes(input.monthLocked)) return "MONTH NOT LOCKED";
    if (!isYes(input.incentiveVerified)) return "INCENTIVE NOT VERIFIED";
    if (!isYes(input.ownerApproval)) return "PENDING OWNER APPROVAL";
    return "READY FOR PAYROLL";
  }
  if (stage === "Production" || stage === "Negative control") {
    if (!isYes(input.managerGate)) return stage === "Production" ? "REVIEW MISSING" : input.managerGate === "Yes" ? "MANAGER APPROVAL MISSING" : "REVIEW MISSING";
    if (!isYes(input.financeGate)) return stage === "Production" ? "EVIDENCE MISSING" : "FINANCE VERIFICATION MISSING";
    if (!isYes(input.monthLocked)) return "MONTH NOT LOCKED";
    if (!isYes(input.incentiveVerified)) return "INCENTIVE NOT VERIFIED";
    if (!isYes(input.ownerApproval)) return "PENDING OWNER APPROVAL";
    return "READY FOR PAYROLL";
  }
  // Sales / Management default
  if (!isYes(input.managerGate)) return "MANAGER APPROVAL MISSING";
  if (!isYes(input.financeGate)) return "FINANCE VERIFICATION MISSING";
  if (!isYes(input.monthLocked)) return "MONTH NOT LOCKED";
  if (!isYes(input.incentiveVerified)) return "INCENTIVE NOT VERIFIED";
  if (!isYes(input.ownerApproval)) return "PENDING OWNER APPROVAL";
  return "READY FOR PAYROLL";
}

/** Chocolate EQ-FIN-CHOC-001: blank qty or net → blank; else qty * net. Never feeds invoice GP. */
export function chocolateLineTotal(quantity: PayrollMoneyInput, netSales: PayrollMoneyInput): string | null {
  if (isBlank(quantity) || isBlank(netSales)) return null;
  return new Decimal(quantity as string | number).times(netSales as string | number).toFixed();
}

/** Chocolate EQ-FIN-CHOC-002: English box|tray product-name regex; else 0 when qty and net present. */
export function chocolateBoxesTraysRevenue(
  productName: string | null | undefined,
  quantity: PayrollMoneyInput,
  netSales: PayrollMoneyInput,
): string | null {
  if (isBlank(quantity) || isBlank(netSales)) return null;
  const match = /box|tray/i.test(String(productName ?? ""));
  if (!match) return "0";
  return new Decimal(quantity as string | number).times(netSales as string | number).toFixed();
}
