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

  it("breaks a reference-style link, not only an inline one", () => {
    expect(neutralize("see [the docs][guide] now")).toBe("see [the docs] [guide] now");
    expect(neutralize("see [the docs][] now")).toBe("see [the docs] [] now");
    expect(isNeutral(neutralize("[x][y]"))).toBe(true);
  });

  it("still neutralizes mentions in short echoed text with astral characters", () => {
    expect(neutralize("hi @slop \u{1f600}")).toBe("hi @\u200bslop \u{1f600}");
  });
});
