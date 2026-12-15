// spec/backend/backlogRule.md, "No recent read decides nothing, and nothing leaves rotation before 1 December 2026"; spec/backend/backlogRule.md, "Work waiting with no merge in fourteen days is dormant"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

describe("backlog figures and impossible calendar instants", () => {
  it("does not count a read observed on a day the calendar lacks", () => {
    const nowMs = Date.parse("2026-03-02T12:00:00.000Z");
    expect(backlogFigures([{ observedAt: "2026-02-30T00:00:00.000Z", waitingOutside: 60, lastMergedAt: null }], nowMs)).toBeNull();
  });

  it("does not let a merge dated on a day the calendar lacks clear dormancy", () => {
    const nowMs = Date.parse("2026-03-02T12:00:00.000Z");
    expect(
      backlogFigures([{ observedAt: "2026-03-02T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2026-02-30T00:00:00Z" }], nowMs),
    ).toEqual({ waiting: 3, lastMergedAt: null });
  });

  it("keeps real instants, with or without milliseconds", () => {
    const nowMs = Date.parse("2026-03-02T12:00:00.000Z");
    expect(
      backlogFigures([{ observedAt: "2026-03-02T00:00:00.000Z", waitingOutside: 3, lastMergedAt: "2024-02-29T00:00:00Z" }], nowMs),
    ).toEqual({ waiting: 3, lastMergedAt: "2024-02-29T00:00:00Z" });
  });
});
