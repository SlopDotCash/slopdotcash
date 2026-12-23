// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { describe, expect, it } from "vitest";
import { mergeActivityLine } from "../src/projections/statistics.ts";
const lineOf = (medianHoursToMerge: number) =>
  mergeActivityLine(
    [{
      repository: "owner/repo",
      observedAt: "2026-12-22T00:00:00.000Z",
      lastAttemptFailed: false,
      lastMergedAt: "2026-12-21T00:00:00.000Z",
      waitingOutside: 2,
      waitingCapped: false,
      mergedOutsideLast30Days: 3,
      medianHoursToMerge,
    }],
    Date.parse("2026-12-22T12:00:00.000Z"),
  );
describe("merge activity median duration", () => {
  it("reads a median rounding to 48 hours as two days", () => {
    expect(lineOf(47.6)).toContain("median 2 days");
    expect(lineOf(48)).toContain("median 2 days");
  });
  it("still reads shorter and longer medians as before", () => {
    expect(lineOf(47.4)).toContain("median 47 hours");
    expect(lineOf(5)).toContain("median 5 hours");
    expect(lineOf(72)).toContain("median 3 days");
    expect(lineOf(0.5)).toContain("median under an hour");
  });
});
