// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

const nowMs = Date.parse("2026-12-12T12:00:00.000Z");

describe("backlog row instants", () => {
  it('a read naming no real day does not decide, and a future-dated read still counts as fresh (spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation")', () => {
    expect(backlogFigures([{ observedAt: "2036-12-12T12:00:00.000Z", waitingOutside: 60, lastMergedAt: null }], nowMs)).toEqual({ waiting: 60, lastMergedAt: null });
    expect(backlogFigures([{ observedAt: "12/12/2026", waitingOutside: 60, lastMergedAt: null }], nowMs)).toBeNull();
    expect(backlogFigures(
      [{ observedAt: "2026-02-30T12:00:00.000Z", waitingOutside: 60, lastMergedAt: null }],
      Date.parse("2026-03-02T13:00:00.000Z"),
    )).toBeNull();
  });

  it('a merge naming no real day is not the latest merge, and a future merge is kept as the latest (spec/backend/backlogRule.md, "Work waiting with no merge in fourteen days is dormant")', () => {
    const row = { observedAt: "2026-12-12T11:00:00.000Z", waitingOutside: 5 };
    expect(backlogFigures([{ ...row, lastMergedAt: "2036-01-01T00:00:00Z" }], nowMs)).toEqual({ waiting: 5, lastMergedAt: "2036-01-01T00:00:00Z" });
    expect(backlogFigures([{ ...row, lastMergedAt: "2026-02-30T00:00:00Z" }], nowMs)).toEqual({ waiting: 5, lastMergedAt: null });
    expect(backlogFigures([{ ...row, lastMergedAt: "2026-12-10T04:28:00Z" }], nowMs)).toEqual({ waiting: 5, lastMergedAt: "2026-12-10T04:28:00Z" });
  });
});
