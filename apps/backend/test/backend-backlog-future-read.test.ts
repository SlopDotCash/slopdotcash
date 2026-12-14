// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"; spec/backend/backlogRule.md, "Work waiting with no merge in fourteen days is dormant"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

const nowMs = Date.parse("2026-12-15T00:00:00.000Z");

describe("backlogFigures future timestamps", () => {
  it("does not treat a future-dated read as fresh", () => {
    expect(backlogFigures([
      { observedAt: "2027-12-15T00:00:00.000Z", waitingOutside: 60, lastMergedAt: null },
    ], nowMs)).toBeNull();
  });

  it("clamps a future merge time to the read time instead of suppressing dormancy for a year", () => {
    expect(backlogFigures([
      { observedAt: "2026-12-15T00:00:00.000Z", waitingOutside: 1, lastMergedAt: "2027-12-15T00:00:00.000Z" },
    ], nowMs)).toEqual({ waiting: 1, lastMergedAt: "2026-12-15T00:00:00.000Z" });
  });

  it("clamps a merge after the read to the read time, not the evaluation time", () => {
    expect(backlogFigures([
      { observedAt: "2026-12-14T23:00:00.000Z", waitingOutside: 60, lastMergedAt: "2027-12-15T00:00:00.000Z" },
    ], nowMs)).toEqual({ waiting: 60, lastMergedAt: "2026-12-14T23:00:00.000Z" });
    expect(backlogFigures([
      { observedAt: "2026-12-14T23:00:00.000Z", waitingOutside: 60, lastMergedAt: "2026-12-14T23:30:00.000Z" },
    ], nowMs)).toEqual({ waiting: 60, lastMergedAt: "2026-12-14T23:00:00.000Z" });
  });

  it("tolerates small writer/reader clock skew but not a read an hour ahead", () => {
    expect(backlogFigures([
      { observedAt: "2026-12-15T00:00:00.001Z", waitingOutside: 60, lastMergedAt: null },
    ], nowMs)).toEqual({ waiting: 60, lastMergedAt: null });
    expect(backlogFigures([
      { observedAt: "2026-12-15T01:00:00.000Z", waitingOutside: 60, lastMergedAt: null },
    ], nowMs)).toBeNull();
  });

  it("keeps current and stale read behaviour", () => {
    expect(backlogFigures([
      { observedAt: "2026-12-15T00:00:00.000Z", waitingOutside: 60, lastMergedAt: "2026-11-01T00:00:00.000Z" },
    ], nowMs)).toEqual({ waiting: 60, lastMergedAt: "2026-11-01T00:00:00.000Z" });
    expect(backlogFigures([
      { observedAt: "2026-12-01T00:00:00.000Z", waitingOutside: 60, lastMergedAt: null },
    ], nowMs)).toBeNull();
  });
});
