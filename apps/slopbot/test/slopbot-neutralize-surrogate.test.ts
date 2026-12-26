// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"
import { describe, expect, it } from "vitest";
import { echoLimit, isNeutral, neutralize } from "../src/publish/text.ts";

describe("neutralized echoed text cut to the echo limit", () => {
  it("drops a character the cut would split instead of leaving a lone surrogate", () => {
    const echoed = neutralize(`${"a".repeat(echoLimit - 1)}\u{1f600}${"b".repeat(10)}`);
    expect(echoed).toBe("a".repeat(echoLimit - 1));
    expect(echoed.isWellFormed()).toBe(true);
    expect(isNeutral(echoed)).toBe(true);
  });

  it("keeps a character that ends exactly at the echo limit", () => {
    const echoed = neutralize(`${"a".repeat(echoLimit - 2)}\u{1f600}${"b".repeat(10)}`);
    expect(echoed).toBe(`${"a".repeat(echoLimit - 2)}\u{1f600}`);
    expect(echoed.length).toBe(echoLimit);
    expect(echoed.isWellFormed()).toBe(true);
  });

  it("still neutralizes mentions in short echoed text with astral characters", () => {
    expect(neutralize("hi @slop \u{1f600}")).toBe("hi @\u200bslop \u{1f600}");
  });

  it("does not let echoed text cross-reference an issue or pull request", () => {
    expect(neutralize("see #123 for details")).toBe("see #\u200b123 for details");
    expect(neutralize("owner/repo#456")).toBe("owner/repo#\u200b456");
    expect(isNeutral(neutralize("see #123"))).toBe(true);
    expect(isNeutral("#123")).toBe(false);
  });

  it("keeps a hash that names no reference as it is", () => {
    expect(neutralize("# heading")).toBe("# heading");
    expect(neutralize("trailing #")).toBe("trailing #");
    expect(neutralize("#abc")).toBe("#abc");
  });
});
