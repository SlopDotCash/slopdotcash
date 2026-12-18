// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { actionOf, animatedHeading } from "../src/screens/home/campaign.ts";

const campaign = { lead: "Ship", actions: ["code", "earn"] } as never;

describe("campaign frame", () => {
  it("wraps a negative action index instead of naming no action", () => {
    expect(actionOf(campaign, { action: -1, characters: 4, phase: "holding" })).toBe("earn");
    expect(actionOf(campaign, { action: 3, characters: 4, phase: "holding" })).toBe("earn");
  });
  it("clamps shown characters to the action", () => {
    expect(animatedHeading(campaign, { action: 0, characters: -1, phase: "typing" })).toBe("Ship ");
    expect(animatedHeading(campaign, { action: 0, characters: 99, phase: "typing" })).toBe("Ship code");
    expect(animatedHeading(campaign, { action: 0, characters: Number.NaN, phase: "typing" })).toBe("Ship ");
  });
});
