import Decimal from "decimal.js";

/** Draft commission tiers only. Not approved payroll policy. */
export const DRAFT_COMMISSION_TIERS = [
  { minExclusive: null as string | null, maxExclusive: "0.85", rate: "0" },
  { minExclusive: "0.85", maxExclusive: "0.90", rate: "0.50" },
  { minExclusive: "0.90", maxExclusive: "0.95", rate: "0.65" },
  { minExclusive: "0.95", maxExclusive: "1.00", rate: "0.80" },
  { minExclusive: "1.00", maxExclusive: "1.10", rate: "1.00" },
  { minExclusive: "1.10", maxExclusive: "1.20", rate: "1.25" },
  { minExclusive: "1.20", maxExclusive: null, rate: "1.50" },
] as const;

export function draftPayoutRate(achievement: string) {
  const value = new Decimal(achievement);
  for (const tier of DRAFT_COMMISSION_TIERS) {
    const minOk = tier.minExclusive == null || value.gte(tier.minExclusive);
    const maxOk = tier.maxExclusive == null || value.lt(tier.maxExclusive);
    if (minOk && maxOk) return new Decimal(tier.rate);
  }
  return new Decimal(0);
}

/** Blank in, blank out: a missing input or a non-positive target gives null, never 0. */
export function draftEstimatedCommission(input: {
  approvedSales: string | null;
  approvedTarget: string | null;
  targetCommission: string | null;
}) {
  if (!input.approvedSales?.trim() || !input.approvedTarget?.trim() || !input.targetCommission?.trim()) return null;
  const sales = new Decimal(input.approvedSales);
  const target = new Decimal(input.approvedTarget);
  if (target.lte(0)) return null;
  const achievement = sales.div(target);
  const rate = draftPayoutRate(achievement.toString());
  const estimated = new Decimal(input.targetCommission).mul(rate);
  return {
    achievement: achievement.toFixed(4),
    payoutRate: rate.toFixed(2),
    estimatedPayout: estimated.toFixed(2),
    policyState: "draft" as const,
  };
}

export function draftTeamLeaderSplit(input: {
  personalAchievement: string;
  teamAchievement: string;
  totalTargetCommission: string;
  personalWeight?: string;
  teamWeight?: string;
}) {
  const personalWeight = new Decimal(input.personalWeight ?? "0.5");
  const teamWeight = new Decimal(input.teamWeight ?? "0.5");
  const total = new Decimal(input.totalTargetCommission);
  const personal = draftEstimatedCommission({
    approvedSales: input.personalAchievement,
    approvedTarget: "1",
    targetCommission: total.mul(personalWeight).toString(),
  });
  const team = draftEstimatedCommission({
    approvedSales: input.teamAchievement,
    approvedTarget: "1",
    targetCommission: total.mul(teamWeight).toString(),
  });
  if (!personal || !team) return null;
  return {
    personal,
    team,
    estimatedPayout: new Decimal(personal.estimatedPayout).plus(team.estimatedPayout).toFixed(2),
    policyState: "draft" as const,
  };
}
