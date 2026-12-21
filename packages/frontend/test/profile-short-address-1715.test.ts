// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/profiles/profile.ts";

describe("profile short address", () => {
  it("shows a short address whole instead of doubling it", () => {
    expect(shortAddress("abc")).toBe("abc");
  });
  it("still shortens an ordinary long address", () => {
    expect(shortAddress("0x1234567890abcdef")).toBe("0x12…cdef");
  });
});
