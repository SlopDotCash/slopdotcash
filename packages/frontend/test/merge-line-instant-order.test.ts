// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { describe, expect, it } from "vitest";
import { type MergeActivityRow, mergeActivityLine } from "../src/projections/statistics.ts";

const row = (patch: Partial<MergeActivityRow>): MergeActivityRow => ({
  repository: "a/a",
  observedAt: "2026-12-03T00:00:00Z",
  lastAttemptFailed: false,
  lastMergedAt: null,
  waitingOutside: 0,
  waitingCapped: false,
  mergedOutsideLast30Days: 0,
  medianHoursToMerge: null,
  ...patch,
});

const merged = (lastMergedAt: string): MergeActivityRow => row({ lastMergedAt, mergedOutsideLast30Days: 1, medianHoursToMerge: 12 });

const fractional = merged("2026-12-01T00:00:00.500Z");
const whole = merged("2026-12-01T00:00:00Z");
const mergedLine = "Merging: last merge 1 day ago · no outside pull request waiting 7+ days · outside pull requests merged in a median 12 hours (30 days) · checked 3 Dec";
const nowMs = Date.parse("2026-12-03T00:00:00.250Z");

describe("mergeActivityLine orders instants, not spellings", () => {
  it("a fractional-second merge is later than the whole second it follows, in either row order", () => {
    expect(mergeActivityLine([fractional, whole], nowMs)).toBe(mergedLine);
    expect(mergeActivityLine([whole, fractional], nowMs)).toBe(mergedLine);
  });

  it("the earliest check is the earliest instant, even when an offset spelling sorts later", () => {
    expect(
      mergeActivityLine(
        [row({ observedAt: "2026-12-01T00:30:00Z" }), row({ repository: "b/b", observedAt: "2026-12-01T01:00:00+02:00" })],
        nowMs,
      ),
    ).toBe("Merging: no merge found · no outside pull request waiting 7+ days · no outside pull request merged in 30 days · checked 30 Nov");
  });
});
