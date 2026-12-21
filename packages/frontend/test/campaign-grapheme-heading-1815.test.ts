// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { animatedHeading, campaignTick, firstFrameOf, type Campaign } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Ship", actions: ["a\u{1F680}b"], accessibleHeading: "Ship a\u{1F680}b" } as unknown as Campaign;

describe("campaign heading", () => {
  it("types whole graphemes", () => {
    expect(firstFrameOf(campaign).characters).toBe(3);
    expect(animatedHeading(campaign, { action: 0, characters: 2, phase: "typing" })).toBe("Ship a\u{1F680}");
    expect(campaignTick(campaign, { action: 0, characters: 2, phase: "typing" }).next.phase).toBe("typing");
  });
  it("still shows the full heading at rest", () => {
    expect(animatedHeading(campaign, firstFrameOf(campaign))).toBe("Ship a\u{1F680}b");
  });
});
