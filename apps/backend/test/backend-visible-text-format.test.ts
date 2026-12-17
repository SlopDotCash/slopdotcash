// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("showsNothing", () => {
  it("reads a string of format characters alone as showing nothing", () => {
    expect(showsNothing("\u2060")).toBe(true);
    expect(showsNothing("\u00ad")).toBe(true);
    expect(showsNothing("\u2066\u2069")).toBe(true);
    expect(showsNothing("\u{e0067}")).toBe(true);
    expect(showsNothing(" \u2060\u200d ")).toBe(true);
  });

  it("still reads visible text as showing something", () => {
    expect(showsNothing("hello")).toBe(false);
    expect(showsNothing("a\u2060b")).toBe(false);
    expect(showsNothing("")).toBe(true);
  });
});
