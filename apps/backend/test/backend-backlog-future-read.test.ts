// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

describe("backlog figures", () => {
  it("does not treat a future-dated count as a fresh read", () => {
    const nowMs = Date.parse("2026-12-17T00:00:00.000Z");
    expect(backlogFigures([{ observedAt: "2027-12-17T00:00:00.000Z", waitingOutside: 99, lastMergedAt: null }], nowMs)).toBeNull();
    expect(backlogFigures([{ observedAt: "2026-12-17T00:00:00.000Z", waitingOutside: 99, lastMergedAt: null }], nowMs)).toEqual({
      waiting: 99,
      lastMergedAt: null,
    });
  });
});
