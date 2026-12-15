// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"
import { describe, expect, it } from "vitest";
import { isNeutral, neutralize } from "../src/publish/text.ts";

describe("neutralized echoed issue references", () => {
  it("does not leave an issue reference for GitHub to autolink", () => {
    const echoed = neutralize("see #123 and owner/repo#45");
    expect(echoed).toBe("see #\u200b123 and owner/repo#\u200b45");
    expect(isNeutral(echoed)).toBe(true);
    expect(isNeutral("#123")).toBe(false);
  });

  it("leaves a hash that names no issue alone", () => {
    expect(neutralize("# heading and C# code")).toBe("# heading and C# code");
    expect(neutralize("hi @slop")).toBe("hi @\u200bslop");
  });
});
