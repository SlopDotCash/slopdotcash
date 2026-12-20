// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/profiles/profile.ts";

describe("profile short address", () => {
  it("shortens a long address to its first and last four characters", () => {
    expect(shortAddress("0x1234567890abcdef")).toBe("0x12…cdef");
    expect(shortAddress("123456789")).toBe("1234…6789");
  });

  it("shows a short address once instead of repeating it around an ellipsis", () => {
    expect(shortAddress("abcd")).toBe("abcd");
    expect(shortAddress("12345678")).toBe("12345678");
    expect(shortAddress("ab")).toBe("ab");
    expect(shortAddress("")).toBe("");
  });
});
