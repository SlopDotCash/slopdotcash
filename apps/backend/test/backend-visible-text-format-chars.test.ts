 // spec/frontend/projectFeed.md, "A reply can be sent only with one to three hundred graphemes and at most three thousand bytes, and not while one is sending"
import { expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

it('A text of format characters alone shows nothing (spec/frontend/projectFeed.md, "A reply can be sent only with one to three hundred graphemes and at most three thousand bytes, and not while one is sending")', () => {
  expect(showsNothing("\u200b")).toBe(true);
  expect(showsNothing("\u2060\ufeff")).toBe(true);
  expect(showsNothing("\u00ad\u200e")).toBe(true);
  expect(showsNothing(" \u200b\u200d ")).toBe(true);
  expect(showsNothing("a\u200bb")).toBe(false);
  expect(showsNothing("hello")).toBe(false);
});
