import { draftPayoutRate } from "../crm/commission";
import { dec, type Num } from "./shared";

/** Draft (Q-01 open): every value here needs owner approval and is never payable. Tiers live in crm/commission.ts. */
export const DRAFT_LABEL = "Draft — needs owner approval (Q-01). Not payable.";

/** E92: target achievement (ratio, 0.95 = 95%) → draft multiplier of target commission. Blank in, blank out. */
export function draftCommissionMultiplier(achievement: Num): string | null {
  const value = dec(achievement);
  return value ? draftPayoutRate(value.toString()).toFixed(2) : null;
}

/** E93: target commission × multiplier. Blank in, blank out. */
export function draftCommission(targetCommission: Num, multiplier: Num): string | null {
  const commission = dec(targetCommission);
  const rate = dec(multiplier);
  return commission && rate ? commission.mul(rate).toFixed(2) : null;
}

/** E94: team leader = 50% of the personal draft + 50% of the team draft. Blank if either side is blank. */
export function leaderSplitCommission(personalDraft: Num, teamDraft: Num): string | null {
  const personal = dec(personalDraft);
  const team = dec(teamDraft);
  return personal && team ? personal.mul("0.5").plus(team.mul("0.5")).toFixed(2) : null;
}
