// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { describe, expect, it } from "vitest";
import { mergeActivityLine, mergeRowOf } from "../src/projections/statistics.ts";

const row = (padded: boolean) => ({
  repository: "owner/repo",
  observedAt: padded ? " 2026-12-22T00:00:00.000Z " : "2026-12-22T00:00:00.000Z",
  lastAttemptFailed: false,
  lastMergedAt: padded ? " 2026-12-21T00:00:00.000Z " : "2026-12-21T00:00:00.000Z",
  waitingOutside: 2,
  waitingCapped: false,
  mergedOutsideLast30Days: 3,
  medianHoursToMerge: 5,
});

describe("merge activity recording spelling", () => {
  it("reads a padded merge row the same as an ordinary one", () => {
    expect(mergeRowOf(row(true))).toEqual(mergeRowOf(row(false)));
    expect(mergeRowOf(row(false)).observedAt).toBe(Date.parse("2026-12-22T00:00:00.000Z"));
    expect(mergeRowOf({ ...row(true), lastMergedAt: null }).lastMergedAt).toBe(0);
  });

  it("shows a padded merge line the same as an ordinary one", () => {
    const nowMs = Date.parse("2026-12-22T12:00:00.000Z");
    expect(mergeActivityLine([row(true)], nowMs)).toBe(mergeActivityLine([row(false)], nowMs));
    expect(mergeActivityLine([row(false)], nowMs)).toContain("last merge");
  });
});
