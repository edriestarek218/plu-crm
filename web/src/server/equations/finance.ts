import Decimal from "decimal.js";
import { dec, type Num, percentOf, sum } from "./shared";

/** E10: one match → matched (not approved), none → waiting, more → mismatch review. */
export function invoiceMatchStatus(matches: number | null): "waiting" | "matched" | "mismatch_review" | null {
  if (matches === null || matches < 0) return null;
  return matches === 0 ? "waiting" : matches === 1 ? "matched" : "mismatch_review";
}

/** E11: counts per status, each reported separately. */
export function missingInvoiceCounts(statuses: string[]) {
  const counts: Record<string, number> = {};
  for (const status of statuses) counts[status] = (counts[status] ?? 0) + 1;
  return counts;
}

/** E12: the action Finance takes for each exception category. */
export const FINANCE_REVIEW_ACTIONS: Record<string, string> = {
  missing_invoice: "Investigate: find the invoice or confirm the order was not billed.",
  duplicate_invoice: "Review both source copies and supersede the wrong one.",
  missing_lead_id: "Ask Sales for the lead ID and link the invoice.",
  lead_mismatch: "Confirm which lead the invoice belongs to before reconciling.",
  amount_mismatch: "Compare the sales value and the invoice; record the reason for the difference.",
  incomplete_costs: "Enter the missing direct costs so gross profit can be calculated.",
  negative_gross_profit: "Review costs and price; a negative GP needs a manager note.",
};

export function financeReviewAction(category: string): string | null {
  return FINANCE_REVIEW_ACTIONS[category] ?? null;
}

/**
 * E13 (draft, D10/Q-16): the payroll month a reference date belongs to. Day 26 or later moves to the next month.
 * Which date drives this is not approved yet.
 */
export function payrollLabel(referenceDate: string | null): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(referenceDate ?? "");
  if (!match) return null;
  let year = Number(match[1]);
  let month = Number(match[2]);
  if (Number(match[3]) > 25) month += 1;
  if (month === 13) { month = 1; year += 1; }
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** E14: verified revenue from eligible, Finance-verified, financially completed invoices only. */
export function verifiedRevenue(invoices: Array<{ amount: Num; eligible: boolean; verified: boolean; completed: boolean }>) {
  return sum(invoices.filter((row) => row.eligible && row.verified && row.completed).map((row) => row.amount));
}

/** E17: Σ max(0, GP) over financially completed orders. A blank GP means the order is not complete, so the total is blank. */
export function commissionableGp(grossProfits: Num[]): string | null {
  let total = new Decimal(0);
  for (const value of grossProfits) {
    const gp = dec(value);
    if (!gp) return null;
    total = total.add(Decimal.max(0, gp));
  }
  return total.toFixed(2);
}

/** E19: sales value minus the verified Finance amount. No tolerance is documented, so any difference is shown. */
export function reconciliationDifference(salesValue: Num, verifiedAmount: Num): string | null {
  const salesAmount = dec(salesValue);
  const verified = dec(verifiedAmount);
  return salesAmount && verified ? salesAmount.sub(verified).toFixed(2) : null;
}

/** E20 and E46: GP ÷ revenue × 100; blank on zero revenue. */
export const gpPercent = (grossProfit: Num, revenue: Num) => percentOf(grossProfit, revenue);
