import { type Num, sum } from "./shared";

/** E74: closed only when every required step is done and there is no open exception. */
export function partnerClosed(steps: { coordination: boolean; finance: boolean; warehouse: boolean; reconciliation: boolean }, openException: boolean) {
  return !openException && steps.coordination && steps.finance && steps.warehouse && steps.reconciliation;
}

/** E75: the last day of the record's month. */
export function partnerClosureDueDate(recordDate: string | null): string | null {
  const match = /^(\d{4})-(\d{2})-\d{2}$/.exec(recordDate ?? "");
  if (!match) return null;
  const lastDay = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0));
  return lastDay.toISOString().slice(0, 10);
}

/** E76: realized revenue and GP from finance-linked eligible transactions. */
export function realizedPartnerTotals(transactions: Array<{ revenue: Num; grossProfit: Num }>) {
  return { revenue: sum(transactions.map((row) => row.revenue)), grossProfit: sum(transactions.map((row) => row.grossProfit)) };
}
