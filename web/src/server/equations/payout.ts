import Decimal from "decimal.js";
import { dec, type Num, sum } from "./shared";

/** E89/E90 (needs approval Q-01): the reported live GP-based bands, in percent of commissionable GP. */
const LIVE_BANDS = {
  flowers: [[120, "1.25"], [110, "1.00"], [100, "0.80"], [90, "0.65"], [80, "0.50"]],
  events: [[120, "1.75"], [110, "1.50"], [100, "1.25"], [90, "1.00"], [80, "0.75"]],
} as const;

export function liveCommissionRate(department: keyof typeof LIVE_BANDS, achievementPercent: Num): string | null {
  const achievement = dec(achievementPercent);
  if (!achievement) return null;
  for (const [atLeast, rate] of LIVE_BANDS[department]) if (achievement.gte(atLeast)) return rate;
  return "0.00";
}

/** E91 (needs approval Q-01): commissionable GP × band rate (percent). Preview only, never payable. */
export function liveSalesCommission(commissionableGp: Num, ratePercent: Num): string | null {
  const gp = dec(commissionableGp);
  const rate = dec(ratePercent);
  return gp && rate ? gp.mul(rate).div(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2) : null;
}

/** E95: approved commission + approved KPI reward. */
export const totalVariablePay = (salesCommission: Num, kpiReward: Num) => sum([salesCommission, kpiReward]);

/** E96: verification-gate revenue − payout-eligible revenue; anything but 0 needs investigation. */
export function commissionReconciliationGap(gateRevenue: Num, payoutRevenue: Num): string | null {
  const gate = dec(gateRevenue);
  const payout = dec(payoutRevenue);
  return gate && payout ? gate.sub(payout).toFixed(2) : null;
}
