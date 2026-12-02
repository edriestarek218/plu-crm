import Decimal from "decimal.js";
import { formatDecimal } from "./format";

/**
 * Percentage contract.
 * Stored value, manual input, formula field references, and CSV numbers are percentage points.
 * 12.5% is stored as 12.5000. It is not the fraction 0.125.
 * A plain 0.125 stays 0.125 points (0.125%). It is never multiplied by 100.
 * An Excel cell is converted from a fraction only when its number format contains %.
 * percent(field) in a formula divides points by 100. The field reference itself does not.
 * Existing percentage values are already points. Nothing is rewritten.
 */
export function excelFormatIsPercentage(numFmt: string | undefined) {
  if (!numFmt) return false;
  return numFmt.replace(/"[^"]*"/g, "").includes("%");
}

export function normalizePercentageInput(raw: string): { ok: true; points: string } | { ok: false; error: string } {
  let text = raw.trim();
  if (text.startsWith("'")) text = text.slice(1).trim();
  if (text.endsWith("%")) text = text.slice(0, -1).trim();
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    return { ok: false, error: "Enter a percentage, such as 12.5 or 12.5%." };
  }
  return { ok: true, points: new Decimal(text).toFixed() };
}

export function percentageFromExcelValue(value: unknown, numFmt?: string): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    const points = excelFormatIsPercentage(numFmt) ? new Decimal(value.toString()).times(100) : new Decimal(value.toString());
    return points.toFixed();
  }
  if (typeof value === "string") {
    const parsed = normalizePercentageInput(value);
    return parsed.ok ? parsed.points : value.trim();
  }
  if (typeof value === "object" && value && "result" in value) {
    return percentageFromExcelValue((value as { result: unknown }).result, numFmt);
  }
  if (value instanceof Date) return null;
  return String(value);
}

export function percentagePointsToExcelFraction(points: string) {
  return new Decimal(points).div(100).toFixed();
}

export function percentagePointsToCsv(points: string | null | undefined) {
  if (points === null || points === undefined || points === "") return "";
  const number = formatDecimal(points);
  return number === "" ? "" : `${number}%`;
}
