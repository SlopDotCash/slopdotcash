import { describe, expect, it } from "vitest";
import { actionOf, animatedHeading } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Build", actions: ["first", "second", "third"] } as Parameters<typeof actionOf>[0];

describe("campaign action index", () => {
  it("wraps a negative action index instead of showing no action", () => {
    expect(actionOf(campaign, { action: -1, characters: 0, phase: "holding" })).toBe("third");
    expect(actionOf(campaign, { action: -3, characters: 0, phase: "holding" })).toBe("first");
    expect(animatedHeading(campaign, { action: -1, characters: 5, phase: "holding" })).toBe("Build third");
  });
  it("keeps in-range and past-the-end indices", () => {
    expect(actionOf(campaign, { action: 0, characters: 0, phase: "holding" })).toBe("first");
    expect(actionOf(campaign, { action: 4, characters: 0, phase: "holding" })).toBe("second");
  });
});
