import Decimal from "decimal.js";
import { dec, type Num, percentOf, sum } from "./shared";

/** E77 and E78: eligible revenue ÷ approved target × 100. */
export const targetAchievement = (eligibleRevenue: Num, approvedTarget: Num) => percentOf(eligibleRevenue, approvedTarget);

/** E79: Σ individual targets − department target; anything but 0 needs review. */
export function targetSumCheck(individualTargets: Num[], departmentTarget: Num): string | null {
  const individuals = sum(individualTargets);
  const department = dec(departmentTarget);
  return individuals !== null && department ? new Decimal(individuals).sub(department).toFixed(2) : null;
}

/**
 * E80 and E86: Σ(score × weight), weights in percent. Missing evidence must not become zero,
 * so one blank score or weight leaves the whole result blank.
 */
export function weightedKpiScore(items: Array<{ score: Num; weightPercent: Num }>): string | null {
  if (items.length === 0) return null;
  let total = new Decimal(0);
  for (const item of items) {
    const score = dec(item.score);
    const weight = dec(item.weightPercent);
    if (!score || !weight) return null;
    total = total.add(score.mul(weight).div(100));
  }
  return total.toFixed(2);
}

/** E81 (draft): a role's approved threshold table, actual → 70…120. Thresholds are per role and not yet supplied. */
export function thresholdScore(actual: Num, thresholds: { score: number; atLeast: Num }[], higherIsBetter = true): number | null {
  const value = dec(actual);
  if (!value || thresholds.length === 0) return null;
  const ordered = [...thresholds].sort((a, b) => b.score - a.score);
  for (const row of ordered) {
    const limit = dec(row.atLeast);
    if (limit && (higherIsBetter ? value.gte(limit) : value.lte(limit))) return row.score;
  }
  return null;
}

/** E82: a 110 or 120 score needs owner approval before it counts. */
export const needsOwnerApproval = (score: number | null) => score !== null && score >= 110;

/** E83: verified required items ÷ required items × 100. Missing evidence lowers completeness, not the score. */
export const kpiCompleteness = (verifiedItems: Num, requiredItems: Num) => percentOf(verifiedItems, requiredItems);

/** E88: round(approved base × multiplier, 2). The multiplier (E87) is acceptanceBackendMultiplier in payroll/engine.ts. */
export function backendBonus(approvedBase: Num, multiplier: Num): string | null {
  const base = dec(approvedBase);
  const factor = dec(multiplier);
  return base && factor ? base.mul(factor).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2) : null;
}
