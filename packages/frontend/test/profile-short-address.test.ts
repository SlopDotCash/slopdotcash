// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/profiles/profile.ts";

describe("shortAddress", () => {
  it.each(["", "abc", "1234567", "12345678"])("leaves the already-short address %j whole instead of repeating it around an ellipsis", (address) => {
    expect(shortAddress(address)).toBe(address);
  });

  it.each([
    ["123456789", "1234…6789"],
    ["0x1234567890abcdef1234567890abcdef12345678", "0x12…5678"],
  ])("shortens the long address %j", (address, expected) => {
    expect(shortAddress(address)).toBe(expected);
  });
});
