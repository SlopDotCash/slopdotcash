// spec/backend/backlogRule.md, "Fifty or more waiting pull requests take a project out of rotation"; spec/backend/backlogRule.md, "No recent read decides nothing, and nothing leaves rotation before 1 December 2026"
import { describe, expect, it } from "vitest";
import { backlogFigures } from "../src/projects/backlogRule.ts";

const now = Date.parse("2026-12-17T05:45:00.000Z");
const row = (observedAt: string, waitingOutside: number) => ({ observedAt, waitingOutside, lastMergedAt: null });

describe("backlog read recency", () => {
  it("a read dated in the future decides nothing", () => {
    expect(backlogFigures([row("2027-01-16T05:45:00.000Z", 60)], now)).toBeNull();
    expect(backlogFigures([row("2026-12-17T05:45:00.001Z", 60)], now)).toBeNull();
  });

  it("a future read does not add to a recent one", () => {
    expect(backlogFigures([row("2026-12-17T05:44:00.000Z", 20), row("2027-01-16T05:45:00.000Z", 60)], now)).toEqual({
      waiting: 20,
      lastMergedAt: null,
    });
  });

  it("a read taken now or within three days still decides", () => {
    expect(backlogFigures([row("2026-12-17T05:45:00.000Z", 60)], now)?.waiting).toBe(60);
    expect(backlogFigures([row("2026-12-14T05:45:00.000Z", 60)], now)?.waiting).toBe(60);
    expect(backlogFigures([row("2026-12-14T05:44:59.999Z", 60)], now)).toBeNull();
  });
});
