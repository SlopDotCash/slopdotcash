// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { campaignOf } from "../gen/frontend__presentation.ts";
import { actionOf, animatedHeading, campaignTick } from "../src/screens/home/campaign.ts";

describe("campaign frame bounds", () => {
  const campaign = campaignOf("Contributor");

  it("a negative action wraps to a real action instead of none", () => {
    const last = campaign.actions[campaign.actions.length - 1] ?? "";
    expect(actionOf(campaign, { action: -1, characters: 0, phase: "typing" })).toBe(last);
    expect(animatedHeading(campaign, { action: -1, characters: last.length, phase: "holding" })).toBe(`${campaign.lead} ${last}`);
  });

  it("a negative character count shows nothing, not all but the last character", () => {
    expect(animatedHeading(campaign, { action: 0, characters: -1, phase: "typing" })).toBe(`${campaign.lead} `);
    const tick = campaignTick(campaign, { action: 0, characters: -5, phase: "typing" });
    expect(tick.next.characters).toBe(1);
  });

  it("an over-long character count is clamped to the action", () => {
    const first = campaign.actions[0] ?? "";
    expect(animatedHeading(campaign, { action: 0, characters: first.length + 10, phase: "holding" })).toBe(`${campaign.lead} ${first}`);
  });
});
