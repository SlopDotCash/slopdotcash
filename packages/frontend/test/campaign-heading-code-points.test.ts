// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { animatedHeading, campaignTick, firstFrameOf, type Campaign } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Ship", actions: ["it \u{1f680} now"], accessibleHeading: "Ship it \u{1f680} now" } as unknown as Campaign;

describe("campaign heading animation", () => {
  it("types and deletes an astral character whole, never half of it", () => {
    const start = firstFrameOf(campaign);
    expect(animatedHeading(campaign, start)).toBe("Ship it \u{1f680} now");
    let frame = campaignTick(campaign, start).next;
    const headings: string[] = [];
    for (let step = 0; step < 40; step += 1) {
      frame = campaignTick(campaign, frame).next;
      headings.push(animatedHeading(campaign, frame));
      if (frame.phase === "holding") break;
    }
    expect(headings).toContain("Ship it ");
    expect(headings).toContain("Ship it \u{1f680}");
    expect(headings.every((heading) => !heading.includes("\ud83d") || heading.includes("\u{1f680}"))).toBe(true);
  });
});
