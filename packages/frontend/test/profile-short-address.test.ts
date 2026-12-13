// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/profiles/profile.ts";

describe("shortAddress", () => {
  it.each([
    ["", ""],
    ["abc", "abc"],
    ["12345678", "12345678"],
    ["123456789", "123456789"],
    ["1234567890", "1234…7890"],
    ["0x1234567890abcdef1234567890abcdef12345678", "0x12…5678"],
  ])("shows %j as %j, shortening only when the ellipsis hides something", (address, expected) => {
    expect(shortAddress(address)).toBe(expected);
  });
});
