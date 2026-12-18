// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/profiles/profile.ts";

describe("profile short address", () => {
  it("shows an address no longer than the two shown ends once", () => {
    expect(shortAddress("abcd")).toBe("abcd");
    expect(shortAddress("abcdefgh")).toBe("abcdefgh");
    expect(shortAddress("")).toBe("");
  });

  it("still shortens a longer address to its two ends", () => {
    expect(shortAddress("0x1234567890abcdef1234567890abcdef12345678")).toBe("0x12\u20265678");
    expect(shortAddress("abcdefghi")).toBe("abcd\u2026fghi");
  });
});
