// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { actionOf, animatedHeading, campaignTick, type Campaign } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Build", actions: ["one", "two"] } as unknown as Campaign;

describe("campaign frame recorded with an unusable action or character count", () => {
  it("wraps a negative or fractional action and restarts a non-finite one", () => {
    expect(actionOf(campaign, { action: -1, characters: 3, phase: "holding" })).toBe("two");
    expect(actionOf(campaign, { action: 1.9, characters: 3, phase: "holding" })).toBe("two");
    expect(actionOf(campaign, { action: Number.NaN, characters: 3, phase: "holding" })).toBe("one");
    expect(campaignTick(campaign, { action: Number.NaN, characters: Number.NaN, phase: "typing" }).next).toEqual({ action: 0, characters: 1, phase: "typing" });
  });

  it("clamps the character count into the action", () => {
    expect(animatedHeading(campaign, { action: 0, characters: -1, phase: "typing" })).toBe("Build");
    expect(animatedHeading(campaign, { action: 0, characters: 99, phase: "typing" })).toBe("Build one");
    expect(animatedHeading({ lead: "  ", actions: ["one"] } as unknown as Campaign, { action: 0, characters: 3, phase: "holding" })).toBe("one");
  });
});
