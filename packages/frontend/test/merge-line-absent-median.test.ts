// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { describe, expect, it } from "vitest";
import { mergeActivityLine } from "../src/projections/statistics.ts";

describe("merge line absent median", () => {
  it(`a null median stays absent and never reads as no merges (spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date")`, () => {
    const nowMs = Date.parse("2026-12-28T12:00:00.000Z");
    const line = mergeActivityLine(
      [
        {
          repository: "acme/widgets",
          observedAt: "2026-12-28T00:00:00.000Z",
          lastAttemptFailed: false,
          lastMergedAt: "2026-12-27T00:00:00.000Z",
          waitingOutside: 0,
          waitingCapped: false,
          mergedOutsideLast30Days: 5,
          medianHoursToMerge: null,
        },
        {
          repository: "acme/gadgets",
          observedAt: "2026-12-28T00:00:00.000Z",
          lastAttemptFailed: false,
          lastMergedAt: "2026-12-26T00:00:00.000Z",
          waitingOutside: 1,
          waitingCapped: false,
          mergedOutsideLast30Days: 2,
          medianHoursToMerge: null,
        },
      ],
      nowMs,
    );
    expect(line).toBe(
      "Merging: last merge 1 day ago · 1 outside pull request waiting 7+ days for a maintainer · 7 outside pull requests merged in 30 days · checked 28 Dec",
    );
  });
});
