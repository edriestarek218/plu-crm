import Decimal from "decimal.js";

/** A number as it arrives from a form, the database or a sheet. Blank means unknown, never zero. */
export type Num = string | number | null | undefined;

export function isBlank(value: Num): value is null | undefined | "" {
  return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
}

export function dec(value: Num): Decimal | null {
  if (isBlank(value)) return null;
  try {
    const parsed = new Decimal(String(value).trim());
    return parsed.isFinite() ? parsed : null;
  } catch {
    return null;
  }
}

/** n / d × 100 to 2 places; blank when either side is blank or the denominator is zero. */
export function percentOf(numerator: Num, denominator: Num): string | null {
  const n = dec(numerator);
  const d = dec(denominator);
  if (!n || !d || d.isZero()) return null;
  return n.div(d).mul(100).toFixed(2);
}

/** n / d to 2 places; blank when either side is blank or the denominator is zero. */
export function ratio(numerator: Num, denominator: Num): string | null {
  const n = dec(numerator);
  const d = dec(denominator);
  if (!n || !d || d.isZero()) return null;
  return n.div(d).toFixed(2);
}

/** Sum to 2 places; blank if any value is blank, because a missing amount is not zero. */
export function sum(values: Num[]): string | null {
  let total = new Decimal(0);
  for (const value of values) {
    const parsed = dec(value);
    if (!parsed) return null;
    total = total.add(parsed);
  }
  return total.toFixed(2);
}

/** Scores from a "rate at least X gives score Y" table, highest band first. Below the lowest band is unconfirmed, so blank. */
export function bandScore(value: Num, bands: ReadonlyArray<readonly [number, number]>): number | null {
  const parsed = dec(value);
  if (!parsed) return null;
  for (const [atLeast, score] of bands) if (parsed.gte(atLeast)) return score;
  return null;
}
