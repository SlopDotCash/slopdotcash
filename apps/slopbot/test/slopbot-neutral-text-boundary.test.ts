// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"
import { describe, expect, it } from "vitest";
import { isNeutral, neutralize } from "../src/publish/text.ts";

describe("neutralize", () => {
  it("neutralizes echoed text", () => {
    expect(isNeutral("plain text")).toBe(true);
    expect(isNeutral("hi @there")).toBe(false);
    expect(neutralize("hi @there")).toContain("@");
  });

  it("reads long text without overflowing the stack", () => {
    expect(isNeutral("a".repeat(100_000))).toBe(true);
    expect(isNeutral(`${"a".repeat(100_000)}@there`)).toBe(false);
  });
});
