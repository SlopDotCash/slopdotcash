// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"; spec/backend/backlogRule.md, "Work waiting with no merge in fourteen days is dormant"; spec/backend/backlogRule.md, "No recent read decides nothing, and nothing leaves rotation before 1 December 2026"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

const nowMs = Date.parse("2026-03-03T00:00:00.000Z");

describe("backlogFigures stored instants", () => {
  it("decides nothing from a read stamped on a nonexistent calendar date", () => {
    // Date.parse rolls 2026-02-30 over to 2 March, which would read as a
    // one-day-old count of sixty waiting pull requests.
    expect(backlogFigures(
      [{ observedAt: "2026-02-30T00:00:00.000Z", waitingOutside: 60, lastMergedAt: null }],
      nowMs,
    )).toBeNull();
  });

  it("ignores a last merge stamped on a nonexistent calendar date", () => {
    expect(backlogFigures(
      [{ observedAt: "2026-03-02T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2026-02-30T00:00:00Z" }],
      nowMs,
    )).toEqual({ waiting: 3, lastMergedAt: null });
  });

  it("keeps a real GitHub mergedAt, which carries no fractional seconds", () => {
    expect(backlogFigures(
      [{ observedAt: "2026-03-02T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2026-03-01T12:34:56Z" }],
      nowMs,
    )).toEqual({ waiting: 3, lastMergedAt: "2026-03-01T12:34:56Z" });
  });

  it("keeps a real read and merge in the millis shape", () => {
    expect(backlogFigures(
      [{ observedAt: "2026-03-02T00:00:00.000Z", waitingOutside: 60, lastMergedAt: "2026-02-01T00:00:00.000Z" }],
      nowMs,
    )).toEqual({ waiting: 60, lastMergedAt: "2026-02-01T00:00:00.000Z" });
  });
});
