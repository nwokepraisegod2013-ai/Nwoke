import { describe, expect, it } from "vitest";
import { dueOccurrences, nextOccurrence } from "../recurrence";

describe("recurrence calendar calculations", () => {
  it("adds daily and weekly intervals", () => {
    expect(nextOccurrence(new Date("2026-01-01T09:00:00.000Z"), "DAILY").toISOString())
      .toBe("2026-01-02T09:00:00.000Z");
    expect(nextOccurrence(new Date("2026-01-01T09:00:00.000Z"), "WEEKLY").toISOString())
      .toBe("2026-01-08T09:00:00.000Z");
  });

  it("clamps month-end without overflowing into the following month", () => {
    expect(nextOccurrence(new Date("2026-01-31T12:00:00.000Z"), "MONTHLY").toISOString())
      .toBe("2026-02-28T12:00:00.000Z");
  });

  it("handles leap-year annual recurrence", () => {
    expect(nextOccurrence(new Date("2024-02-29T12:00:00.000Z"), "YEARLY").toISOString())
      .toBe("2025-02-28T12:00:00.000Z");
  });

  it("returns bounded due occurrences", () => {
    expect(dueOccurrences(
      new Date("2026-01-01T00:00:00.000Z"),
      new Date("2026-01-03T00:00:00.000Z"),
      "DAILY"
    ).map((date) => date.toISOString())).toEqual([
      "2026-01-01T00:00:00.000Z",
      "2026-01-02T00:00:00.000Z",
      "2026-01-03T00:00:00.000Z",
    ]);
  });

  it("rejects invalid intervals", () => {
    expect(() => nextOccurrence(new Date(), "MONTHLY", 0)).toThrow(RangeError);
  });
});
