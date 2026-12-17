import { describe, expect, it } from "vitest";
import { actionOf, animatedHeading, type Campaign } from "../src/screens/home/campaign.ts";
const campaign = { lead: "Lead", actions: ["one", "two"] } as unknown as Campaign;
describe("campaign negative frame", () => {
  it("a negative campaign frame wraps the action and shows no characters", () => {
    expect(actionOf(campaign, { action: -1, characters: 0, phase: "holding" })).toBe("two");
    expect(animatedHeading(campaign, { action: 0, characters: -1, phase: "typing" })).toBe("Lead ");
    expect(animatedHeading(campaign, { action: 1, characters: 2, phase: "typing" })).toBe("Lead tw");
  });
});
