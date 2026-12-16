// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"
import { describe, expect, it } from "vitest";
import { isNeutral, neutralize } from "../src/publish/text.ts";

describe("neutralized echoed issue references", () => {
  it("does not let echoed text cross-reference another item", () => {
    expect(neutralize("see #123 and owner/repo#456")).toBe("see #\u200b123 and owner/repo#\u200b456");
    expect(isNeutral(neutralize("see #123"))).toBe(true);
    expect(isNeutral("see #123")).toBe(false);
  });

  it("leaves a hash that names no item as it was", () => {
    expect(neutralize("a # heading and C# code")).toBe("a # heading and C# code");
    expect(neutralize("trailing #")).toBe("trailing #");
  });
});
