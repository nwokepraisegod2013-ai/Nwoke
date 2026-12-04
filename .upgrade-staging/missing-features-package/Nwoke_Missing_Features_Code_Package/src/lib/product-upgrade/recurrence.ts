export type RecurrenceFrequency = "DAILY" | "WEEKLY" | "MONTHLY" | "QUARTERLY" | "YEARLY";

function daysInMonth(year: number, monthIndex: number) {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/** Adds calendar intervals in UTC and clamps month-end dates (e.g. Jan 31 -> Feb 28). */
export function nextOccurrence(
  from: Date,
  frequency: RecurrenceFrequency,
  interval = 1
): Date {
  if (!Number.isInteger(interval) || interval < 1 || interval > 120) {
    throw new RangeError("interval must be an integer between 1 and 120");
  }
  const result = new Date(from);
  if (Number.isNaN(result.getTime())) throw new TypeError("Invalid date");

  if (frequency === "DAILY") result.setUTCDate(result.getUTCDate() + interval);
  if (frequency === "WEEKLY") result.setUTCDate(result.getUTCDate() + 7 * interval);
  if (frequency === "MONTHLY" || frequency === "QUARTERLY" || frequency === "YEARLY") {
    const months = frequency === "MONTHLY" ? interval : frequency === "QUARTERLY" ? 3 * interval : 12 * interval;
    const day = result.getUTCDate();
    const targetMonth = result.getUTCMonth() + months;
    const year = result.getUTCFullYear() + Math.floor(targetMonth / 12);
    const month = ((targetMonth % 12) + 12) % 12;
    result.setUTCDate(1);
    result.setUTCFullYear(year, month, 1);
    result.setUTCDate(Math.min(day, daysInMonth(year, month)));
  }
  return result;
}

/** Returns occurrences strictly after `after`, bounded to avoid unbounded catch-up loops. */
export function dueOccurrences(
  nextRunAt: Date,
  after: Date,
  frequency: RecurrenceFrequency,
  interval = 1,
  limit = 100
): Date[] {
  if (!Number.isInteger(limit) || limit < 1 || limit > 1000) {
    throw new RangeError("limit must be between 1 and 1000");
  }
  const results: Date[] = [];
  let cursor = new Date(nextRunAt);
  while (cursor <= after && results.length < limit) {
    results.push(cursor);
    cursor = nextOccurrence(cursor, frequency, interval);
  }
  return results;
}
