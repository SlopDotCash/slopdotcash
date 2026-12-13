import { describe, expect, it } from "vitest";
import { type MergeActivityRow, mergeActivityLine } from "../src/projections/statistics.ts";

function row(observedAt: string, lastMergedAt: string): MergeActivityRow {
  return { repository: "owner/repo", observedAt, lastAttemptFailed: false, lastMergedAt, waitingOutside: 0, waitingCapped: false, mergedOutsideLast30Days: 0, medianHoursToMerge: null };
}

describe("mergeActivityLine", () => {
  it(`reads offset timestamps as the instants they name (spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date")`, () => {
    const rows = [row("2026-12-12T01:00:00+02:00", "2026-12-10T10:00:00+02:00"), row("2026-12-12T00:30:00Z", "2026-12-10T09:00:00Z")];
    expect(mergeActivityLine(rows, Date.parse("2026-12-13T08:30:00Z"))).toBe(
      "Merging: last merge 2 days ago \u00b7 no outside pull request waiting 7+ days \u00b7 no outside pull request merged in 30 days \u00b7 checked 11 Dec",
    );
  });
});
