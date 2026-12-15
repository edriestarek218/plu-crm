import { dec, type Num, percentOf, ratio, sum } from "./shared";

/** E66: platform spend in the period. */
export const campaignSpend = (amounts: Num[]) => sum(amounts);

/** E68 CPL, E69 CAC, E70 ROAS: Finance-verified spend over attributed results; blank on zero. */
export const costPerLead = (verifiedSpend: Num, verifiedPaidLeads: Num) => ratio(verifiedSpend, verifiedPaidLeads);
export const customerAcquisitionCost = (verifiedSpend: Num, acquiredCustomers: Num) => ratio(verifiedSpend, acquiredCustomers);
export const returnOnAdSpend = (attributedRevenue: Num, verifiedSpend: Num) => ratio(attributedRevenue, verifiedSpend);

/** E71 */
export const deliverableExecutionRate = (onTimeApproved: Num, due: Num) => percentOf(onTimeApproved, due);

/** E72: planned spend = budget × approved channel share (percent). A plan, not actuals. */
export function budgetAllocation(budget: Num, channelSharePercent: Num): string | null {
  const total = dec(budget);
  const share = dec(channelSharePercent);
  return total && share ? total.mul(share).div(100).toFixed(2) : null;
}

/**
 * E73: attribution from evidence, never from the entry-channel label alone.
 * Conflicting evidence wins, then verified paid evidence, then a CRM-reported source.
 */
export function attributionStatus(input: { crmReportedSource?: string | null; verifiedPaidEvidence?: boolean; conflictingEvidence?: boolean }) {
  if (input.conflictingEvidence) return "evidence_conflict" as const;
  if (input.verifiedPaidEvidence) return "auto_verified_paid" as const;
  if (input.crmReportedSource?.trim()) return "crm_reported" as const;
  return "unattributed" as const;
}
