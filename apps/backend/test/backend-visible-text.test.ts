// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("showsNothing", () => {
  it("format characters alone show nothing, like the joiners already listed", () => {
    expect(showsNothing("\u2060")).toBe(true);
    expect(showsNothing("\u061c\u180e\u2064")).toBe(true);
    expect(showsNothing(" \u200d\ufe0f ")).toBe(true);
    expect(showsNothing("a\u2060")).toBe(false);
    expect(showsNothing("\u{1f468}\u200d\u{1f469}")).toBe(false);
  });
});
