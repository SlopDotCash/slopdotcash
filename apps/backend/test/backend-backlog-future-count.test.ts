// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

const now = Date.parse("2026-12-15T00:00:00.000Z");

describe("backlog figures instants", () => {
  it("does not judge a project on a count observed in the future or loosely dated", () => {
    expect(backlogFigures([{ observedAt: "2026-12-20T00:00:00.000Z", waitingOutside: 60, lastMergedAt: null }], now)).toBeNull();
    expect(backlogFigures([{ observedAt: "2026-12-14", waitingOutside: 60, lastMergedAt: null }], now)).toBeNull();
  });

  it("ignores a merge dated in the future", () => {
    expect(backlogFigures([{ observedAt: "2026-12-14T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2027-01-01T00:00:00.000Z" }], now))
      .toEqual({ waiting: 3, lastMergedAt: null });
  });

  it("still reads a fresh canonical count", () => {
    expect(backlogFigures([{ observedAt: "2026-12-14T00:00:00.000Z", waitingOutside: 60, lastMergedAt: "2026-12-01T00:00:00.000Z" }], now))
      .toEqual({ waiting: 60, lastMergedAt: "2026-12-01T00:00:00.000Z" });
  });
});
