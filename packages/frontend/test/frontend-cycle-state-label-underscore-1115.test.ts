import { describe, expect, it } from "vitest";
import { contributorStateLabel, cycleLifecyclePresentation, cycleStateLabel } from "../src/screens/cycles/labels.ts";

const cycle = (state: string) => ({ state, approvedAt: null, reviewEndsAt: null }) as never;
const nowMs = Date.parse("2026-12-24T12:00:00.000Z");

describe("a cycle or contributor state recorded with underscores", () => {
  it("still shows its label", () => {
    expect(cycleStateLabel("closed_no_awards" as never)).toBe("Closed, no awards");
    expect(cycleStateLabel("closed-no-awards")).toBe("Closed, no awards");
    expect(cycleStateLabel("payment_ready" as never)).toBe("Approved");
    expect(contributorStateLabel("held_below_minimum" as never)).toBe("Held · below min");
    expect(contributorStateLabel("external_share" as never)).toBe("External prize share");
    expect(contributorStateLabel("held-below-minimum")).toBe("Held · below min");
  });
  it("still shows its presentation", () => {
    expect(cycleLifecyclePresentation(cycle("wound_up"), nowMs)).toEqual({ tone: "Caution", icon: "Clock", label: "Held" });
    expect(cycleLifecyclePresentation(cycle("closed_no_awards"), nowMs)).toEqual({ tone: "Neutral", icon: "Slash", label: "Closed, no awards" });
    expect(cycleLifecyclePresentation(cycle("paid"), nowMs)).toEqual({ tone: "Positive", icon: "Check", label: "Paid" });
  });
});
