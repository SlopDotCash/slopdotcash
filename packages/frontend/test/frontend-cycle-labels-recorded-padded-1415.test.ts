// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { contributorStateLabel, cycleLifecycleLabel, cycleLifecyclePresentation, cycleStateLabel } from "../src/screens/cycles/labels.ts";
const labelOf = (state: string) => cycleStateLabel(state as Parameters<typeof cycleStateLabel>[0]);
const contributorOf = (state: string) => contributorStateLabel(state as Parameters<typeof contributorStateLabel>[0]);
const lifecycleOf = (cycle: unknown, nowMs: number) => cycleLifecycleLabel(cycle as Parameters<typeof cycleLifecycleLabel>[0], nowMs);
const presentationOf = (cycle: unknown, nowMs: number) => cycleLifecyclePresentation(cycle as Parameters<typeof cycleLifecyclePresentation>[0], nowMs);
describe("cycle label recording spelling", () => {
  it("labels a padded cycle state the same as an ordinary one", () => {
    expect(labelOf(" Payment Ready ")).toBe("Approved");
    expect(labelOf("CLOSED_NO_AWARDS")).toBe("Closed, no awards");
    expect(contributorOf(" External Share ")).toBe("External prize share");
    expect(contributorOf("held_below_minimum")).toBe("Held · below min");
    expect(lifecycleOf({ state: " Review ", approvedAt: null, reviewEndsAt: " 2026-12-01T00:00:00Z " }, Date.parse("2026-12-02T00:00:00Z"))).toBe("Awaiting approval");
    expect(presentationOf({ state: " Paid ", approvedAt: null, reviewEndsAt: null }, 0)).toEqual({ tone: "Positive", icon: "Check", label: "Paid" });
    expect(labelOf("custom")).toBe("custom");
    expect(labelOf("   ")).toBe("Unknown state");
  });
  it("still labels an ordinary cycle state as before", () => {
    expect(labelOf("payment-ready")).toBe("Approved");
    expect(labelOf("closed-no-awards")).toBe("Closed, no awards");
    expect(contributorOf("external-share")).toBe("External prize share");
    expect(contributorOf("paid")).toBe("Paid");
    expect(lifecycleOf({ state: "review", approvedAt: null, reviewEndsAt: "2026-12-01T00:00:00Z" }, Date.parse("2026-12-02T00:00:00Z"))).toBe("Awaiting approval");
    expect(lifecycleOf({ state: "review", approvedAt: "2026-12-01T00:00:00Z", reviewEndsAt: "2026-12-01T00:00:00Z" }, Date.parse("2026-12-02T00:00:00Z"))).toBe("Under review");
    expect(presentationOf({ state: "paid", approvedAt: null, reviewEndsAt: null }, 0)).toEqual({ tone: "Positive", icon: "Check", label: "Paid" });
  });
});
