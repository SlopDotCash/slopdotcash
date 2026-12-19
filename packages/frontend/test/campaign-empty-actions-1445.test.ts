// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { campaignTick, type Campaign } from "../src/screens/home/campaign.ts";

describe("campaign tick with no actions", () => {
  it("keeps a real action index instead of NaN", () => {
    const campaign = { lead: "Go", actions: [], accessibleHeading: "Go" } as unknown as Campaign;
    const tick = campaignTick(campaign, { action: 0, characters: 0, phase: "deleting" });
    expect(tick.next.action).toBe(0);
    expect(tick.next.phase).toBe("typing");
  });
});
