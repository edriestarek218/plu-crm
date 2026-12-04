export type PeriodChange = {
  /** "none" means no honest percentage exists. The UI must not draw a growth arrow. */
  direction: "up" | "down" | "flat" | "none";
  /** Short text for the card. "n/a" when the previous period has no baseline. */
  label: string;
  /** One-line explanation for tooltips and assistive text. */
  detail: string;
};

/**
 * Percentage change between two counts for the same definition.
 * A zero or missing previous count has no denominator, so no percentage is produced.
 */
export function describeChange(current: number, previous: number | null | undefined): PeriodChange {
  if (previous === null || previous === undefined) {
    return { direction: "none", label: "n/a", detail: "No comparison is defined for this metric." };
  }
  if (previous === 0) {
    return {
      direction: "none",
      label: "n/a",
      detail: current > 0 ? "The previous period had no records, so a percentage change is not defined." : "No records in either period.",
    };
  }
  const percent = Math.round(((current - previous) / previous) * 1000) / 10;
  if (percent === 0) return { direction: "flat", label: "0%", detail: `Unchanged from ${previous} in the previous period.` };
  const sign = percent > 0 ? "+" : "−";
  return {
    direction: percent > 0 ? "up" : "down",
    label: `${sign}${Math.abs(percent)}%`,
    detail: `${previous} in the previous period.`,
  };
}
