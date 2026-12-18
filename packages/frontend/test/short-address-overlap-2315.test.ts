// spec/frontend/views.md, "Story: Read a contributor's profile"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/profiles/profile.ts";

describe("shortAddress", () => {
  it("shows an address no longer than its two ends whole", () => {
    expect(shortAddress("abc")).toBe("abc");
    expect(shortAddress("12345678")).toBe("12345678");
    expect(shortAddress("")).toBe("");
  });

  it("still shortens a longer address", () => {
    expect(shortAddress("123456789")).toBe("1234\u20266789");
    expect(shortAddress("0x1234567890abcdef")).toBe("0x12\u2026cdef");
  });
});
