// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { actionOf, animatedHeading, campaignTick } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Ship", actions: ["fast", "safe"] } as never;

describe("campaign frame", () => {
  it("wraps a negative or fractional action instead of showing no action", () => {
    expect(actionOf(campaign, { action: -1, characters: 0, phase: "holding" })).toBe("safe");
    expect(actionOf(campaign, { action: 1.9, characters: 0, phase: "holding" })).toBe("safe");
    expect(actionOf(campaign, { action: Number.NaN, characters: 0, phase: "holding" })).toBe("fast");
  });

  it("clamps an impossible character count to the shown action", () => {
    expect(animatedHeading(campaign, { action: 0, characters: -2, phase: "typing" })).toBe("Ship");
    expect(animatedHeading(campaign, { action: 0, characters: Number.NaN, phase: "typing" })).toBe("Ship");
    expect(animatedHeading(campaign, { action: 0, characters: 99, phase: "typing" })).toBe("Ship fast");
  });

  it("advances from an empty campaign without a NaN action", () => {
    const empty = { lead: "Ship", actions: [] } as never;
    expect(campaignTick(empty, { action: 0, characters: 0, phase: "deleting" }).next).toEqual({ action: 0, characters: 0, phase: "typing" });
    expect(campaignTick(campaign, { action: -1, characters: 0, phase: "deleting" }).next.action).toBe(0);
  });
});
