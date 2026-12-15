import { dec, type Num, percentOf } from "./shared";

/**
 * E97: the payroll cycle for a month is the 26th of the previous month to the 25th, with the
 * October 2026 exception of 1–25 October. Which transaction date assigns a period is still Q-16.
 */
export function payrollCycle(month: string | null): { from: string; to: string } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(month ?? "");
  if (!match) return null;
  const year = Number(match[1]);
  const value = Number(match[2]);
  if (value < 1 || value > 12) return null;
  const to = `${month}-25`;
  if (month === "2026-10") return { from: "2026-10-01", to };
  const previous = value === 1 ? `${year - 1}-12` : `${year}-${String(value - 1).padStart(2, "0")}`;
  return { from: `${previous}-26`, to };
}

/** E98 (draft, Q-21): ready to lock only with manager signoff, Finance verification and owner approval. */
export function monthEndLockReady(input: { managerSignoff: boolean; financeVerified: boolean; ownerApproved: boolean }) {
  return input.managerSignoff && input.financeVerified && input.ownerApproved;
}

/** E104: pre-incentive net profit − total variable pay. */
export function postIncentiveNetProfit(preIncentiveProfit: Num, totalVariablePay: Num): string | null {
  const profit = dec(preIncentiveProfit);
  const pay = dec(totalVariablePay);
  return profit && pay ? profit.sub(pay).toFixed(2) : null;
}

/** E105 */
export const postIncentiveMargin = (postIncentiveProfit: Num, revenueBase: Num) => percentOf(postIncentiveProfit, revenueBase);

/** E106 (needs decision Q-20): which reported band a margin falls in. The action for each band is not decided, so none is taken. */
export function profitabilityBand(marginPercent: Num): "at_or_above_8" | "between_7_and_8" | "below_7" | null {
  const margin = dec(marginPercent);
  if (!margin) return null;
  return margin.gte(8) ? "at_or_above_8" : margin.gte(7) ? "between_7_and_8" : "below_7";
}
