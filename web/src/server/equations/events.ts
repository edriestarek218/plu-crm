import { dec, type Num, ratio } from "./shared";

/** E45: eligible verified event revenue ÷ eligible events; blank when there are none. */
export const eventAverageOrderValue = (revenue: Num, eligibleEvents: Num) => ratio(revenue, eligibleEvents);

/** E47: self-generated qualified opportunities and how many were fully paid. */
export function selfGeneratedOpportunityScore(qualified: number | null, fullyPaid: number | null): number | null {
  if (qualified === null || fullyPaid === null) return null;
  if (qualified >= 4 && fullyPaid >= 2) return 120;
  if (qualified >= 4 && fullyPaid >= 1) return 110;
  if (qualified >= 3 && fullyPaid >= 1) return 100;
  if (qualified >= 3) return 90;
  if (qualified >= 2) return 70;
  return 0;
}

/** E48: team external completed events. Zero is not documented in the sheet, so it stays blank. */
export function externalGrowthScore(completedEvents: number | null): number | null {
  if (completedEvents === null || completedEvents <= 0) return null;
  return ([70, 80, 90, 100, 110] as const)[completedEvents - 1] ?? 120;
}

/** E49: (feedback points + review-link points + zero-complaint points) / 10 × 100. */
export function clientExperienceScore(feedbackCoveragePercent: Num, reviewLinks: number | null, complaints: number | null): number | null {
  const coverage = dec(feedbackCoveragePercent);
  if (!coverage || reviewLinks === null || complaints === null) return null;
  const feedback = coverage.gte(80) ? 5 : coverage.gte(70) ? 4 : coverage.gte(60) ? 3 : coverage.gte(50) ? 2 : 0;
  return ((feedback + (reviewLinks >= 1 ? 3 : 0) + (complaints === 0 ? 2 : 0)) / 10) * 100;
}

/** E52: closed on or before the due date (ISO dates compare as text). */
export function closureOnTime(completedOn: string | null, dueOn: string | null): boolean | null {
  if (!completedOn || !dueOn) return null;
  return completedOn <= dueOn;
}
