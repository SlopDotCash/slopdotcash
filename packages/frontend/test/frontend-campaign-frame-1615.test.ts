// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { animatedHeading, type Campaign } from "../src/screens/home/campaign.ts";

const campaign = { lead: "We", actions: ["ship", "fix"], accessibleHeading: "We ship" } as unknown as Campaign;

describe("campaign heading frame", () => {
  it("a frame before the first character shows the lead alone", () => {
    expect(animatedHeading(campaign, { action: 0, characters: -1, phase: "typing" })).toBe("We ");
    expect(animatedHeading(campaign, { action: 0, characters: Number.NaN, phase: "typing" })).toBe("We ");
  });

  it("a frame past the end or on a wrapped action still names a whole action", () => {
    expect(animatedHeading(campaign, { action: 0, characters: 99, phase: "holding" })).toBe("We ship");
    expect(animatedHeading(campaign, { action: -1, characters: 3, phase: "holding" })).toBe("We fix");
    expect(animatedHeading(campaign, { action: 1, characters: 2, phase: "typing" })).toBe("We fi");
  });
});
