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
});

describe("neutralized echoed text cannot form references or block structure", () => {
  const z = "\u200b";
  it.each([
    ["ok\n# Fake verdict", "ok # Fake verdict"],
    ["ok\r\n- [ ] done", "ok  - [ ] done"],
    ["ok\r> quoted", "ok > quoted"],
    ["a\tb", "a b"],
    ["a\u0085b", "a b"],
    ["a\u2028b", "a b"],
    ["a\u2029b", "a b"],
    ["a\u0000b\u007fc\u009bd", "a b c d"],
    ["x\n```\ncode\n```", "x ``` code ```"],
    ["Title\n===", "Title ==="],
    ["see #123 please", `see #${z}123 please`],
    ["see SlopDotCash/slopdotcash#42", `see SlopDotCash/slopdotcash#${z}42`],
    ["see GH-123", `see G${z}H-123`],
    ["see gh-9", `see g${z}h-9`],
    ["[click][evil]", "[click] [evil]"],
    ["[evil][]", "[evil] []"],
    ["![alt][img]", "![alt] [img]"],
    ["hi @slop", `hi @${z}slop`],
    ["<b>x</b>", "&lt;b>x&lt;/b>"],
    ["[x](https://e.com)", `[x] (https:${z}//e.com)`],
    ["[x]: https://e.com", `[x] : https:${z}//e.com`],
    ["www.example.com", `www${z}.example.com`],
    ["plain text, no markup.", "plain text, no markup."],
    ["# Title and C# notes", "# Title and C# notes"],
    ["colour #fff", "colour #fff"],
    ["GH-abc and G H-1", "GH-abc and G H-1"],
    ["HIGH-123 and xGH-9 stay faithful", "HIGH-123 and xGH-9 stay faithful"],
    ["(GH-7) and _GH-8", `(G${z}H-7) and _GH-8`],
    ["array[0] and [note] done", "array[0] and [note] done"],
    [`see #${z}123`, `see #${z}123`],
    ["hi \u{1f600} ok", "hi \u{1f600} ok"],
  ])("neutralizes %j", (input, expected) => {
    const echoed = neutralize(input);
    expect(echoed).toBe(expected);
    expect(isNeutral(echoed)).toBe(true);
    expect(/[\p{Cc}\u2028\u2029]/u.test(echoed)).toBe(false);
  });
});
