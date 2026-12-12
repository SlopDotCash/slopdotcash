// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { boundedContribution, boundedText } from "../src/flows/projects/proposal.ts";

describe("proposal text bounds", () => {
  it("does not count invisible characters toward a minimum", () => {
    expect(boundedText("\u200b".repeat(8), 8, 120)).toBe(false);
    expect(boundedText("\u202e".repeat(24), 24, 600)).toBe(false);
    expect(boundedText("\u2800".repeat(2), 2, 80)).toBe(false);
    expect(boundedContribution("\ue000".repeat(6), 6, 2_000)).toBe(false);
    expect(boundedText(`short${"\u200b".repeat(20)}`, 8, 120)).toBe(false);
  });

  it("keeps visible text and the raw maximum", () => {
    expect(boundedText("A real headline", 8, 120)).toBe(true);
    expect(boundedContribution("Merged pull requests that fix a reproduced bug.", 6, 2_000)).toBe(true);
    expect(boundedText("a".repeat(121), 8, 120)).toBe(false);
    expect(boundedText(`family \u{1f468}\u200d\u{1f469} headline`, 8, 120)).toBe(true);
  });
});
