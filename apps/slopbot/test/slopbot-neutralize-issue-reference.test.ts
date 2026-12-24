// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"
import { describe, expect, it } from "vitest";
import { isNeutral, neutralize } from "../src/publish/text.ts";

describe("neutralized echoed text cannot cross-reference an issue or pull request", () => {
  it("puts a zero-width space after a # before a digit", () => {
    expect(neutralize("see #123 for details")).toBe("see #\u200b123 for details");
    expect(neutralize("owner/repo#456")).toBe("owner/repo#\u200b456");
    expect(isNeutral(neutralize("see #123"))).toBe(true);
    expect(isNeutral("#123")).toBe(false);
  });

  it("leaves a # that starts no reference untouched", () => {
    expect(neutralize("# heading")).toBe("# heading");
    expect(neutralize("trailing #")).toBe("trailing #");
    expect(isNeutral("# heading")).toBe(true);
  });
});
