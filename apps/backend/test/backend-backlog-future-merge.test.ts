// spec/backend/backlogRule.md, "Work waiting with no merge in fourteen days is dormant"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

describe("backlog figures", () => {
  it("a merge dated in the future is not the last merge", () => {
    const nowMs = Date.parse("2026-12-15T00:00:00.000Z");
    const observedAt = "2026-12-15T00:00:00.000Z";
    expect(backlogFigures([{ observedAt, waitingOutside: 3, lastMergedAt: "2027-01-14T00:00:00.000Z" }], nowMs)).toEqual({ waiting: 3, lastMergedAt: null });
    expect(backlogFigures([{ observedAt, waitingOutside: 3, lastMergedAt: "2026-12-01T00:00:00.000Z" }], nowMs)).toEqual({ waiting: 3, lastMergedAt: "2026-12-01T00:00:00.000Z" });
  });
});
