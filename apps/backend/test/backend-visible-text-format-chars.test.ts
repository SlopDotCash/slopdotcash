// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("visible text", () => {
  it("shows nothing for format characters alone", () => {
    expect(showsNothing("\u00ad")).toBe(true);
    expect(showsNothing("\u2060")).toBe(true);
    expect(showsNothing("\ufeff")).toBe(true);
  });

  it("keeps real text visible", () => {
    expect(showsNothing("a\u2060")).toBe(false);
    expect(showsNothing("")).toBe(true);
  });
});
