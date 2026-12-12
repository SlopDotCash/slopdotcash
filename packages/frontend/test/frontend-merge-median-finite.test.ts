// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { describe, expect, it } from "vitest";
import { mergeIndexValid } from "../src/screens/projects/summary.ts";

const row = {
  repository: "slopdotcash/slop",
  observedAt: "2026-11-17T06:00:00.000Z",
  lastAttemptFailed: false,
  lastMergedAt: "2026-11-16T18:00:00.000Z",
  waitingOutside: 2,
  waitingCapped: false,
  mergedOutsideLast30Days: 9,
  medianHoursToMerge: 20,
  openOutside: 6,
  openOutsideCapped: false,
};

const indexWith = (medianHoursToMerge: number | null) => new Map([["slop", [{ ...row, medianHoursToMerge }]]]);

describe("merge index validation", () => {
  it("refuses a non-finite median", () => {
    expect(mergeIndexValid(indexWith(Number.POSITIVE_INFINITY))).toBe(false);
    expect(mergeIndexValid(indexWith(Number.NaN))).toBe(false);
    expect(mergeIndexValid(indexWith(-1))).toBe(false);
  });

  it("keeps a finite or absent median", () => {
    expect(mergeIndexValid(indexWith(20))).toBe(true);
    expect(mergeIndexValid(indexWith(0))).toBe(true);
    expect(mergeIndexValid(indexWith(null))).toBe(true);
  });
});
