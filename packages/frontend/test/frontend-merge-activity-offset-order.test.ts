// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { describe, expect, it } from "vitest";
import { mergeActivityLine, type MergeActivityRow } from "../src/projections/statistics.ts";

const row = (overrides: Partial<MergeActivityRow>): MergeActivityRow => ({
  repository: "owner/repo",
  observedAt: "2026-12-26T12:00:00Z",
  lastAttemptFailed: false,
  lastMergedAt: null,
  waitingOutside: 0,
  waitingCapped: false,
  mergedOutsideLast30Days: 1,
  medianHoursToMerge: 2,
  ...overrides,
});

describe("merge activity timestamp order", () => {
  it("picks the latest merge by instant, not by timestamp text, when offsets differ", () => {
    // 2026-12-26T10:00:00+14:00 is 2026-12-25T20:00:00Z, earlier than 2026-12-25T23:30:00Z
    // even though its text sorts later.
    const line = mergeActivityLine(
      [row({ lastMergedAt: "2026-12-26T10:00:00+14:00" }), row({ repository: "owner/other", lastMergedAt: "2026-12-25T23:30:00Z" })],
      Date.parse("2026-12-26T21:00:00Z"),
    );
    expect(line).toContain("last merge today");
  });

  it("picks the earliest check by instant, not by timestamp text, when offsets differ", () => {
    // 2026-12-27T00:30:00+14:00 is 2026-12-26T10:30:00Z, earlier than
    // 2026-12-26T23:00:00-02:00 (2026-12-27T01:00:00Z) even though its text sorts later.
    const line = mergeActivityLine(
      [row({ observedAt: "2026-12-27T00:30:00+14:00" }), row({ repository: "owner/other", observedAt: "2026-12-26T23:00:00-02:00" })],
      Date.parse("2026-12-28T12:00:00Z"),
    );
    expect(line).toContain("checked 26 Dec");
  });
});
