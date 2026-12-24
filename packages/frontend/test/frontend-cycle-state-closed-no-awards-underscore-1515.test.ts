import { describe, expect, it } from "vitest";
import { contributorStateLabel, cycleLifecycleLabel, cycleLifecyclePresentation, cycleStateLabel } from "../src/screens/cycles/labels.ts";

const cycle = (state: string) => ({ state, approvedAt: null, reviewEndsAt: null }) as never;
const now = Date.parse("2026-12-24T00:00:00Z");

describe("a cycle state recorded with underscores", () => {
  it("still labels the cycle and contributor states", () => {
    expect(cycleStateLabel("closed_no_awards" as never)).toBe("Closed, no awards");
    expect(cycleStateLabel("payment_ready" as never)).toBe("Approved");
    expect(cycleStateLabel("Settlement Planned" as never)).toBe("Payment ready");
    expect(cycleStateLabel("external_provisional" as never)).toBe("Provisional");
    expect(cycleStateLabel("wound-up")).toBe("Held");
    expect(contributorStateLabel("external_share" as never)).toBe("External prize share");
    expect(contributorStateLabel("held_below_minimum" as never)).toBe("Held \u00b7 below min");
    expect(contributorStateLabel("paid")).toBe("Paid");
  });
  it("still presents the lifecycle with its tone", () => {
    expect(cycleLifecycleLabel(cycle("payment_ready"), now)).toBe("Approved");
    expect(cycleLifecyclePresentation(cycle("wound_up"), now)).toEqual({ tone: "Caution", icon: "Clock", label: "Held" });
    expect(cycleLifecyclePresentation(cycle("closed_no_awards"), now)).toEqual({ tone: "Neutral", icon: "Slash", label: "Closed, no awards" });
    expect(cycleLifecyclePresentation(cycle("paid"), now)).toEqual({ tone: "Positive", icon: "Check", label: "Paid" });
  });
});
