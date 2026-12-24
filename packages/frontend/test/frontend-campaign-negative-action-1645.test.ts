import { describe, expect, it } from "vitest";
import { actionOf, animatedHeading } from "../src/screens/home/campaign.ts";

const campaign = { lead: "We", actions: ["build", "ship"] } as never;

describe("a campaign frame behind the first action", () => {
  it("still wraps to the last action instead of going blank", () => {
    expect(actionOf(campaign, { action: -1, characters: 4, phase: "holding" })).toBe("ship");
    expect(actionOf(campaign, { action: -2, characters: 5, phase: "holding" })).toBe("build");
    expect(actionOf(campaign, { action: 3, characters: 4, phase: "holding" })).toBe("ship");
    expect(actionOf(campaign, { action: 0, characters: 5, phase: "holding" })).toBe("build");
  });
  it("still shows no characters for a negative count instead of trimming the end", () => {
    expect(animatedHeading(campaign, { action: 0, characters: -3, phase: "typing" })).toBe("We ");
    expect(animatedHeading(campaign, { action: 0, characters: 2, phase: "typing" })).toBe("We bu");
    expect(animatedHeading(campaign, { action: -1, characters: 4, phase: "holding" })).toBe("We ship");
  });
});
