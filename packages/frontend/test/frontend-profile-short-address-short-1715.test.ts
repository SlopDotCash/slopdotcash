// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/profiles/profile.ts";
describe("profile short address", () => {
  it("shows an address that already fits as itself", () => {
    expect(shortAddress("abcd")).toBe("abcd");
    expect(shortAddress("abcdefgh")).toBe("abcdefgh");
    expect(shortAddress("")).toBe("");
  });
  it("still shortens a longer address as before", () => {
    expect(shortAddress("0x1234567890abcdef")).toBe("0x12…cdef");
    expect(shortAddress("123456789")).toBe("1234…6789");
  });
});
