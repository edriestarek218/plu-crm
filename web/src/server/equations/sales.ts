import { bandScore, dec, type Num, percentOf } from "./shared";

/** E24: eligible orders worth at least the threshold (EGP 10,000). A blank value is not counted. */
export function highValueOrderCount(orderValues: Num[], threshold: Num = 10000): number {
  const limit = dec(threshold);
  return orderValues.filter((value) => {
    const parsed = dec(value);
    return parsed !== null && limit !== null && parsed.gte(limit);
  }).length;
}

/** E25, and the attach rates E28, E30, E31, E32 (denominator still to be confirmed by the client). */
export const highValueRate = (highValue: Num, eligibleCompleted: Num) => percentOf(highValue, eligibleCompleted);
export const attachRate = (ordersWithItem: Num, eligibleOrders: Num) => percentOf(ordersWithItem, eligibleOrders);

/** E34 */
export const accuracyErrorRate = (countedErrors: Num, eligibleOrders: Num) => percentOf(countedErrors, eligibleOrders);

/** E35: 0 errors → 120; ≤0.5% → 100; ≤1% → 90; ≤1.5% → 80; <2% → 70; else 0. A verified critical error → 0. */
export function accuracyScore(countedErrors: number | null, errorRatePercent: Num, criticalVerified = false): number | null {
  if (criticalVerified) return 0;
  if (countedErrors === 0) return 120;
  const rate = dec(errorRatePercent);
  if (countedErrors === null || !rate) return null;
  if (rate.lte(0.5)) return 100;
  if (rate.lte(1)) return 90;
  if (rate.lte(1.5)) return 80;
  if (rate.lt(2)) return 70;
  return 0;
}

/** E36: attendance rate bands. Below 90% is not documented, so it stays blank. */
export const attendanceScore = (ratePercent: Num) => bandScore(ratePercent, [[100, 120], [99, 110], [97, 100], [95, 90], [93, 80], [90, 70]]);

/** E37: handover rate bands. Below 80% is not documented, so it stays blank. */
export const handoverScore = (ratePercent: Num) => bandScore(ratePercent, [[100, 120], [98, 110], [95, 100], [90, 90], [85, 80], [80, 70]]);
