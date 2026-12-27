// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import type { Campaign } from "../gen/frontend__presentation.ts";
import { animatedHeading, campaignTick, firstFrameOf } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Ship", actions: ["a🚀b👩‍💻c"], accessibleHeading: "Ship a🚀b👩‍💻c" } as unknown as Campaign;

describe("campaign heading typing", () => {
  it("types whole graphemes, never half a character", () => {
    const frames = [0, 1, 2, 3, 4, 5].map((characters) => animatedHeading(campaign, { action: 0, characters, phase: "typing" }));
    expect(frames).toEqual(["Ship ", "Ship a", "Ship a🚀", "Ship a🚀b", "Ship a🚀b👩‍💻", "Ship a🚀b👩‍💻c"]);
    expect(firstFrameOf(campaign).characters).toBe(5);
    expect(campaignTick(campaign, { action: 0, characters: 5, phase: "typing" }).next.phase).toBe("holding");
  });
});
