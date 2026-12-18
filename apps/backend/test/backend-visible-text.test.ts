// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"; spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("visible text", () => {
  it("treats text of only format characters as showing nothing", () => {
    for (const text of ["\u00ad", "\u061c", "\u180e", "\u200e", "\u2060", "\u2064", "\u2060\u200e"]) {
      expect(showsNothing(text)).toBe(true);
    }
    expect(showsNothing("a\u2060")).toBe(false);
    expect(showsNothing("hello")).toBe(false);
  });
});
