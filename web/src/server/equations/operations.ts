import Decimal from "decimal.js";
import { dec, type Num, percentOf } from "./shared";

/** E58: min(1, actual / target). */
export function quantityTaskScore(actual: Num, target: Num): string | null {
  const done = dec(actual);
  const goal = dec(target);
  if (!done || !goal || goal.lte(0)) return null;
  return Decimal.min(1, done.div(goal)).toFixed(2);
}

/** E59: min(1, correct / applicable). */
export const accuracyTaskScore = quantityTaskScore;

/** E60: correct = 1, partial = 0.5, not completed = 0. N/A has no approved treatment, so it is blank. */
export function complianceTaskScore(result: "correct" | "partial" | "not_completed" | "na" | null): number | null {
  return result === "correct" ? 1 : result === "partial" ? 0.5 : result === "not_completed" ? 0 : null;
}

/** E65: verified flower waste EGP ÷ flower supply purchases EGP × 100. Purchases come from the ERP; blank until it supplies them. */
export const flowerWasteRatio = (verifiedWaste: Num, supplyPurchases: Num) => percentOf(verifiedWaste, supplyPurchases);
