// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { describe, expect, it } from "vitest";
import { mergeActivityLine, type MergeActivityRow } from "../src/projections/statistics.ts";

const row = (lastMergedAt: string, observedAt: string): MergeActivityRow => ({
  repository: "acme/tool",
  observedAt,
  lastAttemptFailed: false,
  lastMergedAt,
  waitingOutside: 0,
  waitingCapped: false,
  mergedOutsideLast30Days: 0,
  medianHoursToMerge: null,
});

describe("merge activity line", () => {
  it("picks the latest merge and earliest check by instant, not by timestamp text", () => {
    const line = mergeActivityLine(
      [
        row("2026-12-01T01:00:00Z", "2026-12-10T01:00:00+02:00"),
        row("2026-12-01T02:00:00+02:00", "2026-12-10T00:30:00Z"),
      ],
      Date.parse("2026-12-02T00:30:00Z"),
    );
    expect(line).toContain("last merge today");
    expect(line).toContain("checked 9 Dec");
  });
});
