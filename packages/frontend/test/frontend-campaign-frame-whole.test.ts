// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { actionOf, animatedHeading, campaignTick } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Lead", actions: ["one", "two"] };

describe("campaign frame", () => {
  it("keeps the heading on a whole frame", () => {
    expect(actionOf(campaign, { action: Number.NaN, characters: 0, phase: "holding" })).toBe("one");
    expect(actionOf(campaign, { action: -1, characters: 0, phase: "holding" })).toBe("one");
    expect(actionOf(campaign, { action: 0.5, characters: 0, phase: "holding" })).toBe("one");
    expect(actionOf(campaign, { action: 3, characters: 0, phase: "holding" })).toBe("two");
    expect(animatedHeading(campaign, { action: 0, characters: Number.NaN, phase: "typing" })).toBe("Lead ");
    expect(animatedHeading(campaign, { action: 1, characters: 2, phase: "typing" })).toBe("Lead tw");
    expect(campaignTick(campaign, { action: 0, characters: 0.5, phase: "deleting" }).next.characters).toBe(0);
    expect(campaignTick(campaign, { action: Number.POSITIVE_INFINITY, characters: 0, phase: "deleting" }).next.action).toBe(1);
    expect(campaignTick(campaign, { action: 0, characters: 2, phase: "deleting" }).next.characters).toBe(1);
  });
});
