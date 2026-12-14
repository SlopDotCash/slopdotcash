import { describe, expect, it } from "vitest";
import { standingCoverState } from "../src/fee/standingRules.ts";

const day = 24 * 60 * 60 * 1000;
const start = Date.parse("2026-11-01T00:00:00.000Z");
const facts = (closedAt: string) => ({
  windowStart: new Date(start).toISOString(),
  merged: false,
  closed: true,
  closedAt,
  keepMarked: true,
  strikeSeenAt: new Date(start + 22 * day).toISOString(),
});

describe("standing cover strike window", () => {
  it("never strikes for a closure that predates the cover window", () => {
    const before = new Date(start - 30 * day).toISOString();
    expect(standingCoverState(facts(before), start + 30 * day)).toBe("clear");
    expect(standingCoverState(facts(before), start + day)).toBe("watch");
  });

  it("still strikes for a closure inside the window, boundary included", () => {
    const inside = new Date(start + day).toISOString();
    expect(standingCoverState(facts(inside), start + 30 * day)).toBe("strike");
    expect(standingCoverState(facts(new Date(start).toISOString()), start + 30 * day)).toBe("strike");
  });
});
