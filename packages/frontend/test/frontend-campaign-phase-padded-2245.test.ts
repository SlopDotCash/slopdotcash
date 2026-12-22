// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { campaignTick } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Build", actions: ["one", "two"], accessibleHeading: "Build one" } as never;

describe("campaign phase recording spelling", () => {
  it("ticks a padded phase the same as an ordinary one", () => {
    expect(campaignTick(campaign, { action: 0, characters: 3, phase: " Holding " as never })).toEqual(campaignTick(campaign, { action: 0, characters: 3, phase: "holding" }));
    expect(campaignTick(campaign, { action: 0, characters: 3, phase: "DELETING" as never }).next).toEqual({ action: 0, characters: 2, phase: "deleting" });
    expect(campaignTick(campaign, { action: 0, characters: 1, phase: " typing " as never }).next).toEqual({ action: 0, characters: 2, phase: "typing" });
  });

  it("still advances an ordinary phase", () => {
    expect(campaignTick(campaign, { action: 0, characters: 0, phase: "deleting" }).next).toEqual({ action: 1, characters: 0, phase: "typing" });
  });
});
