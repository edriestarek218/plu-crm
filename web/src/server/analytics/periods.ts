export const RANGE_KEYS = [
  "today",
  "yesterday",
  "this_week",
  "last_week",
  "last_7_days",
  "this_month",
  "last_month",
  "last_30_days",
  "this_quarter",
  "last_quarter",
  "this_year",
  "last_year",
] as const;

export type RangeKey = (typeof RANGE_KEYS)[number];

export type Range = { start: Date; end: Date; label: string };

function parts(date: Date, timeZone: string) {
  const bag = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(date).map((part) => [part.type, part.value]),
  );
  return { year: Number(bag.year), month: Number(bag.month), day: Number(bag.day) };
}

export function zonedTimeToUtc(year: number, month: number, day: number, hour: number, timeZone: string) {
  const guess = new Date(Date.UTC(year, month - 1, day, hour, 0, 0));
  const bag = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(guess).map((part) => [part.type, part.value]),
  );
  const asUtc = Date.UTC(Number(bag.year), Number(bag.month) - 1, Number(bag.day), Number(bag.hour), Number(bag.minute), Number(bag.second));
  return new Date(guess.getTime() - (asUtc - guess.getTime()));
}

function startOfDay(year: number, month: number, day: number, timeZone: string) {
  return zonedTimeToUtc(year, month, day, 0, timeZone);
}

function addDays(year: number, month: number, day: number, days: number) {
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function reportingRange(key: string, timeZone: string, now = new Date()): Range {
  const zone = timeZone || "UTC";
  const today = parts(now, zone);
  const dayStart = startOfDay(today.year, today.month, today.day, zone);
  if (key === "today") return { start: dayStart, end: startOfDay(addDays(today.year, today.month, today.day, 1).year, addDays(today.year, today.month, today.day, 1).month, addDays(today.year, today.month, today.day, 1).day, zone), label: "Today" };
  if (key === "yesterday") {
    const previous = addDays(today.year, today.month, today.day, -1);
    return { start: startOfDay(previous.year, previous.month, previous.day, zone), end: dayStart, label: "Yesterday" };
  }
  if (key === "last_7_days") {
    const previous = addDays(today.year, today.month, today.day, -6);
    const next = addDays(today.year, today.month, today.day, 1);
    return { start: startOfDay(previous.year, previous.month, previous.day, zone), end: startOfDay(next.year, next.month, next.day, zone), label: "Last 7 days" };
  }
  if (key === "this_month" || key === "last_month") {
    const month = key === "this_month" ? today.month : today.month === 1 ? 12 : today.month - 1;
    const year = key === "this_month" ? today.year : today.month === 1 ? today.year - 1 : today.year;
    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    return { start: startOfDay(year, month, 1, zone), end: startOfDay(nextYear, nextMonth, 1, zone), label: key === "this_month" ? "This month" : "Last month" };
  }
  if (key === "this_year" || key === "last_year") {
    const year = key === "this_year" ? today.year : today.year - 1;
    return { start: startOfDay(year, 1, 1, zone), end: startOfDay(year + 1, 1, 1, zone), label: key === "this_year" ? "This year" : "Last year" };
  }
  if (key === "last_30_days") {
    const previous = addDays(today.year, today.month, today.day, -29);
    const next = addDays(today.year, today.month, today.day, 1);
    return { start: startOfDay(previous.year, previous.month, previous.day, zone), end: startOfDay(next.year, next.month, next.day, zone), label: "Last 30 days" };
  }
  const weekday = new Date(Date.UTC(today.year, today.month - 1, today.day)).getUTCDay();
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  if (key === "this_week" || key === "last_week") {
    const monday = addDays(today.year, today.month, today.day, key === "this_week" ? mondayOffset : mondayOffset - 7);
    const next = addDays(monday.year, monday.month, monday.day, 7);
    return { start: startOfDay(monday.year, monday.month, monday.day, zone), end: startOfDay(next.year, next.month, next.day, zone), label: key === "this_week" ? "This week" : "Last week" };
  }
  if (key === "this_quarter" || key === "last_quarter") {
    const currentQuarter = Math.floor((today.month - 1) / 3);
    const quarter = key === "this_quarter" ? currentQuarter : (currentQuarter + 3) % 4;
    const year = key === "this_quarter" ? today.year : currentQuarter === 0 ? today.year - 1 : today.year;
    const month = quarter * 3 + 1;
    const nextMonth = month + 3;
    const nextYear = nextMonth > 12 ? year + 1 : year;
    return { start: startOfDay(year, month, 1, zone), end: startOfDay(nextYear, nextMonth > 12 ? nextMonth - 12 : nextMonth, 1, zone), label: key === "this_quarter" ? "This quarter" : "Last quarter" };
  }
  const next = addDays(today.year, today.month, today.day, 1);
  return { start: dayStart, end: startOfDay(next.year, next.month, next.day, zone), label: "Today" };
}

export function comparisonRange(key: string, current: Range, timeZone: string): Range {
  if (key === "this_month") return reportingRange("last_month", timeZone, new Date(current.end.getTime() - 1));
  if (key === "this_year") return reportingRange("last_year", timeZone, new Date(current.end.getTime() - 1));
  if (key === "this_week") return reportingRange("last_week", timeZone, new Date(current.end.getTime() - 1));
  if (key === "this_quarter") return reportingRange("last_quarter", timeZone, new Date(current.end.getTime() - 1));
  if (key === "today") return reportingRange("yesterday", timeZone, new Date(current.end.getTime() - 1));
  // A completed calendar period is compared with the calendar period before it, not an equal-length window.
  // The anchor is one millisecond before the completed period starts, so "this_*" resolves to the prior period.
  const before = new Date(current.start.getTime() - 1);
  if (key === "last_month") return reportingRange("this_month", timeZone, before);
  if (key === "last_year") return reportingRange("this_year", timeZone, before);
  if (key === "last_week") return reportingRange("this_week", timeZone, before);
  if (key === "last_quarter") return reportingRange("this_quarter", timeZone, before);
  return previousRange(current);
}

export function previousRange(current: Range): Range {
  const length = current.end.getTime() - current.start.getTime();
  return { start: new Date(current.start.getTime() - length), end: current.start, label: "Previous period" };
}
