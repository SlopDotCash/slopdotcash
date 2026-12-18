// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("visible text", () => {
  it("treats zero-width, direction and invisible-operator characters as showing nothing", () => {
    for (const code of [0x00ad, 0x061c, 0x180e, 0x200b, 0x200e, 0x200f, 0x202a, 0x202e, 0x2060, 0x2063, 0x2066, 0x206f]) {
      expect(showsNothing(String.fromCodePoint(code))).toBe(true);
    }
    expect(showsNothing("\u200b \u2060\u202e")).toBe(true);
    expect(showsNothing("a\u200b")).toBe(false);
    expect(showsNothing("hello")).toBe(false);
  });
});
