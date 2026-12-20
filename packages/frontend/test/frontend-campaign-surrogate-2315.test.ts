// spec/frontend/presentation.md, "The campaign keeps one stable accessible heading and respects reduced motion"
import { describe, expect, it } from "vitest";
import { animatedHeading } from "../src/screens/home/campaign.ts";

describe("animatedHeading", () => {
  const campaign = { lead: "Build", actions: ["a\u{1f680}b"] } as Parameters<typeof animatedHeading>[0];

  it("holds back a character whose second half has not been typed yet", () => {
    expect(animatedHeading(campaign, { action: 0, characters: 2, phase: "typing" })).toBe("Build a");
  });

  it("shows the whole character once both halves are typed", () => {
    expect(animatedHeading(campaign, { action: 0, characters: 3, phase: "typing" })).toBe("Build a\u{1f680}");
    expect(animatedHeading(campaign, { action: 0, characters: 4, phase: "holding" })).toBe("Build a\u{1f680}b");
  });
});
