// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { actionOf, animatedHeading } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Lead", actions: ["One", "Two"] } as never;

describe("campaign frame clamping", () => {
  it("keeps a negative or fractional frame inside the actions and the heading", () => {
    expect(actionOf(campaign, { action: -1, characters: 3, phase: "holding" })).toBe("Two");
    expect(actionOf(campaign, { action: 1.9, characters: 3, phase: "holding" })).toBe("Two");
    expect(animatedHeading(campaign, { action: 0, characters: -1, phase: "typing" })).toBe("Lead ");
    expect(animatedHeading(campaign, { action: 0, characters: 99, phase: "typing" })).toBe("Lead One");
    expect(animatedHeading(campaign, { action: 0, characters: 1.9, phase: "typing" })).toBe("Lead O");
  });
});
