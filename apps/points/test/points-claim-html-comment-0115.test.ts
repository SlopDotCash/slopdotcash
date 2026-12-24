// spec/points/census.md, "A maintainer claim counts only from a trusted association or a claim label, and a claim comment lapses after seven days"
import { describe, expect, it } from "vitest";
import { hasClaimLine } from "../src/kernels/scoring/selection.ts";

describe("hasClaimLine", () => {
  it("ignores a claim line hidden in an HTML comment (spec/points/census.md, \"A maintainer claim counts only from a trusted association or a claim label\")", () => {
    expect(hasClaimLine("<!--\nCLAIMING: taking this\n-->", false)).toBe(false);
    expect(hasClaimLine("<!-- CLAIMING: taking this -->", false)).toBe(false);
    expect(hasClaimLine("<!-- template, do not edit\nCLAIMING: taking this", false)).toBe(false);
  });

  it("still counts a visible claim line after a comment or a fence", () => {
    expect(hasClaimLine("<!-- template -->\nCLAIMING: taking this", false)).toBe(true);
    expect(hasClaimLine("<!--\n-->\nCLAIMING: taking this", false)).toBe(true);
    expect(hasClaimLine("```\n<!--\n```\nCLAIMING: taking this", false)).toBe(true);
    expect(hasClaimLine("CLAIMING: taking this", false)).toBe(true);
  });
});
