// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"
import { describe, expect, it } from "vitest";
import { echoLimit, isNeutral, neutralize } from "../src/publish/text.ts";

const citation =
  'spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App\'s own actor, and echoed text is neutralized"';

describe("neutralized echoed text cut to the echo limit", () => {
  it(`drops a neutralization the cut would split instead of leaving half of it (${citation})`, () => {
    expect(neutralize(`${"a".repeat(echoLimit - 1)}@slop${"b".repeat(10)}`)).toBe("a".repeat(echoLimit - 1));
    expect(neutralize(`${"a".repeat(echoLimit - 2)}<tag${"b".repeat(10)}`)).toBe("a".repeat(echoLimit - 2));
    expect(neutralize(`${"a".repeat(echoLimit - 1)}](https://example.invalid)${"b".repeat(10)}`)).toBe(
      "a".repeat(echoLimit - 1),
    );
    expect(neutralize(`${"a".repeat(echoLimit - 1)}://example.invalid${"b".repeat(10)}`)).toBe(
      "a".repeat(echoLimit - 1),
    );
  });

  it(`keeps a neutralization that ends exactly at the echo limit (${citation})`, () => {
    const echoed = neutralize(`${"a".repeat(echoLimit - 4)}<${"b".repeat(10)}`);
    expect(echoed).toBe(`${"a".repeat(echoLimit - 4)}&lt;`);
    expect(echoed.length).toBe(echoLimit);
    expect(isNeutral(echoed)).toBe(true);
  });

  it(`drops a lone high surrogate at the truncation point but keeps one that fits (${citation})`, () => {
    const lone = String.fromCharCode(0xd800);
    expect(neutralize(`${"a".repeat(echoLimit - 1)}${lone}b`)).toBe("a".repeat(echoLimit - 1));
    expect(neutralize(`${"a".repeat(echoLimit - 1)}${lone}`)).toBe(`${"a".repeat(echoLimit - 1)}${lone}`);
    expect(neutralize(`${"a".repeat(echoLimit - 1)}\u{1f600}b`)).toBe("a".repeat(echoLimit - 1));
  });

  it(`still neutralizes mentions and markup inside the limit (${citation})`, () => {
    expect(neutralize("hi @slop <tag> [x](https://example.invalid) www.example.invalid")).toBe(
      "hi @\u200bslop &lt;tag> [x] (https:\u200b//example.invalid) www\u200b.example.invalid",
    );
  });
});
