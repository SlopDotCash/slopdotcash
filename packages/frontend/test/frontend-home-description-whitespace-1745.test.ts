// spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"
import { describe, expect, it } from "vitest";
import { homeDescription } from "../src/screens/home/listing.ts";
const shown = (description: string) =>
  homeDescription({ description, funding: { monthlyPool: false }, rewardAsset: undefined } as never);
describe("home description whitespace", () => {
  it("shows no blank text for whitespace alone and drops padding", () => {
    expect(shown("   ")).toBe("");
    expect(shown("  Build rooms.  ")).toBe("Build rooms.");
    expect(shown(`${" ".repeat(501)}Build rooms.`)).toBe("Build rooms.");
  });
  it("still reads an ordinary description as before", () => {
    expect(shown("Build rooms.")).toBe("Build rooms.");
    expect(shown("a".repeat(501))).toBe(`${"a".repeat(500)}...`);
  });
});
