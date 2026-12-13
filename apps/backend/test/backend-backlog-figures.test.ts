// spec/backend/backlogRule.md, "No recent read decides nothing, and nothing leaves rotation before 1 December 2026"; spec/backend/backlogRule.md, "Work waiting with no merge in fourteen days is dormant"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

const nowMs = Date.parse("2026-12-13T12:00:00.000Z");

describe("backlogFigures read times", () => {
  it("does not count an impossible or future observedAt as a recent read", () => {
    expect(backlogFigures([
      { observedAt: "2026-02-30T12:00:00.000Z", waitingOutside: 60, lastMergedAt: null },
    ], Date.parse("2026-03-02T12:00:00.000Z"))).toBeNull();
    expect(backlogFigures([
      { observedAt: "2026-12-14T12:00:00.000Z", waitingOutside: 60, lastMergedAt: null },
    ], nowMs)).toBeNull();
    expect(backlogFigures([
      { observedAt: "2026-12-13T11:00:00.000Z", waitingOutside: 60, lastMergedAt: null },
    ], nowMs)).toEqual({ waiting: 60, lastMergedAt: null });
  });

  it("does not let an impossible or future lastMergedAt suppress dormancy", () => {
    const figures = backlogFigures([
      {
        observedAt: "2026-12-13T11:00:00.000Z",
        waitingOutside: 3,
        lastMergedAt: "2026-11-30T12:00:00Z",
      },
      {
        observedAt: "2026-12-13T11:00:00.000Z",
        waitingOutside: 2,
        lastMergedAt: "2026-02-30T12:00:00Z",
      },
      {
        observedAt: "2026-12-13T11:00:00.000Z",
        waitingOutside: 1,
        lastMergedAt: "2027-01-01T12:00:00Z",
      },
    ], nowMs);
    expect(figures).toEqual({ waiting: 6, lastMergedAt: "2026-11-30T12:00:00Z" });
  });
});
