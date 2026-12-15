// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/profiles/profile.ts";
describe("profile short address", () => {
  it("an address no longer than its preview reads whole", () => {
    expect(shortAddress("abc")).toBe("abc");
    expect(shortAddress("")).toBe("");
    expect(shortAddress("12345678")).toBe("12345678");
  });
  it("a long address still shortens", () => {
    expect(shortAddress("0x1234567890abcdef")).toBe("0x12…cdef");
  });
});
