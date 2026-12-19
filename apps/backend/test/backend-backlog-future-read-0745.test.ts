// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"; spec/backend/backlogRule.md, "Work waiting with no merge in fourteen days is dormant"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

const nowMs = Date.parse("2026-12-19T00:00:00.000Z");
const row = (observedAt: string, waitingOutside: number, lastMergedAt: string | null = null) => ({ observedAt, waitingOutside, lastMergedAt });

describe("backlogFigures", () => {
  it("counts a fresh past read as before", () => {
    expect(backlogFigures([row("2026-12-18T00:00:00.000Z", 7, "2026-12-17T00:00:00.000Z")], nowMs)).toEqual({
      waiting: 7,
      lastMergedAt: "2026-12-17T00:00:00.000Z",
    });
  });

  it("does not treat a count observed in the future as fresh", () => {
    expect(backlogFigures([row("2027-12-19T00:00:00.000Z", 60)], nowMs)).toBeNull();
    expect(backlogFigures([row("2026-12-18T00:00:00.000Z", 7), row("2027-12-19T00:00:00.000Z", 60)], nowMs)?.waiting).toBe(7);
  });

  it("ignores a last merge dated in the future", () => {
    expect(backlogFigures([row("2026-12-18T00:00:00.000Z", 7, "2027-01-01T00:00:00.000Z")], nowMs)).toEqual({ waiting: 7, lastMergedAt: null });
  });
});
