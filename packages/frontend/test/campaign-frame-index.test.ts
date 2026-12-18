// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { campaignOf } from "../gen/frontend__presentation.ts";
import { actionOf, animatedHeading, campaignTick } from "../src/screens/home/campaign.ts";

describe("campaign frame", () => {
  const campaign = campaignOf("Contributor");

  it("a fractional or negative action names that action, not none of them", () => {
    expect(actionOf(campaign, { action: 0.5, characters: 0, phase: "typing" })).toBe(campaign.actions[0]);
    expect(actionOf(campaign, { action: -1, characters: 0, phase: "typing" })).toBe(campaign.actions[campaign.actions.length - 1]);
    expect(actionOf(campaign, { action: Number.NaN, characters: 0, phase: "typing" })).toBe(campaign.actions[0]);
  });

  it("negative characters show none of the action, not most of it", () => {
    expect(animatedHeading(campaign, { action: 0, characters: -1, phase: "typing" })).toBe(`${campaign.lead} `);
    expect(animatedHeading(campaign, { action: 0, characters: 1.9, phase: "typing" })).toBe(`${campaign.lead} ${campaign.actions[0]?.slice(0, 1)}`);
  });

  it("a fractional frame ticks to a whole next frame", () => {
    const tick = campaignTick(campaign, { action: 0.5, characters: 0, phase: "deleting" });
    expect(Number.isInteger(tick.next.action)).toBe(true);
    expect(tick.next).toEqual({ action: campaign.actions.length > 1 ? 1 : 0, characters: 0, phase: "typing" });
  });
});
