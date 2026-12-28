// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

const citation = 'spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"';

describe("visible text", () => {
  it(`text of only format characters shows nothing (${citation})`, () => {
    expect(showsNothing("\u2060")).toBe(true);
    expect(showsNothing("\u00ad\u2063")).toBe(true);
    expect(showsNothing("\u{e0020}")).toBe(true);
    expect(showsNothing("\u061c ")).toBe(true);
  });

  it(`real text still shows, with or without a format character (${citation})`, () => {
    expect(showsNothing("hello")).toBe(false);
    expect(showsNothing("a\u2060b")).toBe(false);
    expect(showsNothing(" \u0301")).toBe(true);
    expect(showsNothing("")).toBe(true);
  });
});
