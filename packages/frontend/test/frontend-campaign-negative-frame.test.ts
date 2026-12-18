// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { actionOf, animatedHeading, type Campaign } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Ship", actions: ["code", "docs"] } as unknown as Campaign;

describe("campaign frame", () => {
  it(`a negative character count shows none of the action, not nearly all of it (spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion")`, () => {
    expect(animatedHeading(campaign, { action: 0, characters: 2, phase: "typing" })).toBe("Ship co");
    expect(animatedHeading(campaign, { action: 0, characters: -1, phase: "typing" })).toBe("Ship ");
    expect(animatedHeading(campaign, { action: 0, characters: Number.NaN, phase: "typing" })).toBe("Ship ");
    expect(actionOf(campaign, { action: -1, characters: 0, phase: "typing" })).toBe("docs");
  });
});
