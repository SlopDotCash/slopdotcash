import { describe, expect, it } from "vitest";
import { awaitingApproval, contributorStateLabel, cycleLifecyclePresentation, cycleStateLabel } from "../src/screens/cycles/labels.ts";

const state = (value: string) => value as never;
const cycle = (value: string) => ({ state: value, approvedAt: null, reviewEndsAt: "2026-12-01T00:00:00.000Z" }) as never;
const nowMs = Date.parse("2026-12-02T00:00:00.000Z");

describe("a cycle state recorded with underscores", () => {
  it("still shows its label", () => {
    expect(cycleStateLabel(state("closed_no_awards"))).toBe("Closed, no awards");
    expect(cycleStateLabel(state("Payment_Ready"))).toBe("Approved");
    expect(cycleStateLabel(state("closed-no-awards"))).toBe("Closed, no awards");
    expect(contributorStateLabel(state("held_below_minimum"))).toBe("Held · below min");
    expect(contributorStateLabel(state("external_share"))).toBe("External prize share");
  });
  it("still reads approval and presentation", () => {
    expect(awaitingApproval(cycle("Review"), nowMs)).toBe(true);
    expect(cycleLifecyclePresentation(cycle("wound_up"), nowMs)).toEqual({ tone: "Caution", icon: "Clock", label: "Held" });
    expect(cycleLifecyclePresentation(cycle("Paid"), nowMs).tone).toBe("Positive");
    expect(cycleLifecyclePresentation(cycle("closed_no_awards"), nowMs).tone).toBe("Neutral");
  });
});
