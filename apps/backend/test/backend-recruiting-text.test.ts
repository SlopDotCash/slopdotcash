// spec/backend/recruitingOptIn.md, "Introductions reach only opted-in open contributors through Slop Inbox with zero emails"
import { describe, expect, it } from "vitest";
import { characterCount } from "../src/recruiting/text.ts";

describe("recruiting text character count", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(characterCount("🚀".repeat(51))).toBe(51);
    expect(characterCount("🚀".repeat(5))).toBe(5);
    expect(characterCount("Acme")).toBe(4);
  });
});
