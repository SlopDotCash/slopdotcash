// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { describe, expect, it } from "vitest";
import { mergeRowOf } from "../src/projections/statistics.ts";

const row = (observedAt: string, lastMergedAt: string | null) =>
  mergeRowOf({
    repository: "owner/repo",
    observedAt,
    lastAttemptFailed: false,
    lastMergedAt,
    waitingOutside: 0,
    waitingCapped: false,
    mergedOutsideLast30Days: 0,
    medianHoursToMerge: null,
  });

describe("merge activity day", () => {
  it("keeps merge activity dated on a day that exists, leap day included", () => {
    expect(row("2026-12-10T00:00:00.000Z", "2024-02-29T00:00:00.000Z").observedAt).toBe(Date.parse("2026-12-10T00:00:00.000Z"));
    expect(row("2026-12-10T00:00:00.000Z", "2024-02-29T00:00:00.000Z").lastMergedAt).toBe(Date.parse("2024-02-29T00:00:00.000Z"));
  });

  it("refuses merge activity dated a day that does not exist", () => {
    for (const day of ["2026-02-30T00:00:00.000Z", "2026-04-31T00:00:00.000Z", "2026-02-29T00:00:00.000Z"]) {
      expect(row(day, null).observedAt).toBe(-1);
      expect(row("2026-12-10T00:00:00.000Z", day).lastMergedAt).toBe(-1);
    }
  });
});
