// spec/slopbot/submissionFeeGate.md, "Only a live fee with a published contract asks, and only a new outside pull request of a project with the setting on"
import { describe, expect, it } from "vitest";
import { standingCoverState } from "../src/fee/standingRules.ts";

const dayMs = 24 * 60 * 60 * 1000;
const windowStart = "2026-12-01T00:00:00.000Z";
const start = Date.parse(windowStart);

describe("standing cover state", () => {
  it("does not strike for a close before the window opens", () => {
    expect(standingCoverState({
      windowStart,
      merged: false,
      closed: true,
      closedAt: "2026-11-01T00:00:00.000Z",
      keepMarked: true,
      strikeSeenAt: "2026-11-02T00:00:00.000Z",
    }, start + 22 * dayMs)).toBe("clear");
  });
  it("still strikes for a marked close inside the window", () => {
    expect(standingCoverState({
      windowStart,
      merged: false,
      closed: true,
      closedAt: "2026-12-10T00:00:00.000Z",
      keepMarked: true,
      strikeSeenAt: "2026-12-11T00:00:00.000Z",
    }, start + 13 * dayMs)).toBe("strike");
  });
});
