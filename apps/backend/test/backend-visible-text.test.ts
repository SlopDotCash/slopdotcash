// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"; spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("text that shows nothing", () => {
  it("treats invisible format characters as nothing visible", () => {
    for (const text of ["\u2060", "\u00ad", "\u200e", "\u061c", "\u2064", "\u{E0061}", " \u2060\u200d "]) {
      expect(showsNothing(text)).toBe(true);
    }
  });

  it("still sees ordinary text", () => {
    expect(showsNothing("a")).toBe(false);
    expect(showsNothing("\u2060a")).toBe(false);
  });
});
