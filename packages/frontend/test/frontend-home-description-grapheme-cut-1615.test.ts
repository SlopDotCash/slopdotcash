// spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"
import { describe, expect, it } from "vitest";
import { homeDescription, type ListedProject } from "../src/screens/home/listing.ts";
const shown = (description: string) =>
  homeDescription({ description, funding: { monthlyPool: false }, rewardAsset: undefined } as unknown as Pick<ListedProject, "description" | "funding" | "rewardAsset">);
describe("home description cut", () => {
  it("does not split a character at the limit", () => {
    expect(shown(`${"a".repeat(499)}e\u0301${"b".repeat(10)}`)).toBe(`${"a".repeat(499)}...`);
    expect(shown(`${"a".repeat(498)}e\u0301${"b".repeat(10)}`)).toBe(`${"a".repeat(498)}e\u0301...`);
  });
  it("still cuts an ordinary long description as before", () => {
    expect(shown("a".repeat(501))).toBe(`${"a".repeat(500)}...`);
    expect(shown("hello")).toBe("hello");
  });
});
