import { expect, it } from "vitest";
import { comparisonRange, previousRange, reportingRange } from "./periods";

it("keeps a month inside the reporting timezone", () => {
  const range = reportingRange("this_month", "Asia/Riyadh", new Date("2024-03-15T12:00:00Z"));
  expect(range.start.toISOString()).toBe("2024-02-29T21:00:00.000Z");
  expect(range.end.toISOString()).toBe("2024-03-31T21:00:00.000Z");
  const previous = previousRange(range);
  expect(previous.end.toISOString()).toBe(range.start.toISOString());
  expect(previous.start.toISOString()).toBe("2024-01-29T21:00:00.000Z");
});

it("covers the leap day in a year range", () => {
  const range = reportingRange("this_year", "UTC", new Date("2024-02-29T00:00:00Z"));
  expect(range.start.toISOString()).toBe("2024-01-01T00:00:00.000Z");
  expect(range.end.toISOString()).toBe("2025-01-01T00:00:00.000Z");
});

it("compares a completed calendar period with the calendar period before it", () => {
  const now = new Date("2024-03-15T12:00:00Z");
  const lastMonth = reportingRange("last_month", "UTC", now);
  expect(lastMonth.start.toISOString()).toBe("2024-02-01T00:00:00.000Z");
  const before = comparisonRange("last_month", lastMonth, "UTC");
  expect(before.start.toISOString()).toBe("2024-01-01T00:00:00.000Z");
  expect(before.end.toISOString()).toBe("2024-02-01T00:00:00.000Z");
  const lastYear = reportingRange("last_year", "UTC", now);
  expect(comparisonRange("last_year", lastYear, "UTC").start.toISOString()).toBe("2022-01-01T00:00:00.000Z");
  const lastWeek = reportingRange("last_week", "UTC", now);
  const weekBefore = comparisonRange("last_week", lastWeek, "UTC");
  expect(weekBefore.end.toISOString()).toBe(lastWeek.start.toISOString());
  expect(weekBefore.end.getTime() - weekBefore.start.getTime()).toBe(7 * 86400000);
});
