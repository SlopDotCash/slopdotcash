// spec/frontend/projectFeed.md, "A reply can be sent only with one to three hundred graphemes and at most three thousand bytes, and not while one is sending"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("visible text", () => {
  it("a zero-width space, word joiner or soft hyphen alone shows nothing", () => {
    for (const text of ["\u200b", "\u2060", "\u00ad", "\u200b \u2060\u00ad"]) {
      expect(showsNothing(text)).toBe(true);
    }
  });

  it("text with a visible character still shows something", () => {
    expect(showsNothing("a\u200b")).toBe(false);
    expect(showsNothing("\u200b.")).toBe(false);
  });
});
