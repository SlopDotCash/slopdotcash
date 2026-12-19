// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("visible text", () => {
  it("text of only invisible operators, word joiners or zero-width spaces shows nothing", () => {
    for (const text of ["\u2061", "\u2062", "\u2063", "\u2064", "\u2060", "\u200b", " \u2062\u200b "]) {
      expect(showsNothing(text)).toBe(true);
    }
  });

  it("text with a visible character shows something", () => {
    expect(showsNothing("\u2062a")).toBe(false);
    expect(showsNothing("hello")).toBe(false);
  });
});
