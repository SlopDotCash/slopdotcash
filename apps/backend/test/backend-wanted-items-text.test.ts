// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { describe, expect, it } from "vitest";
import { characterCount } from "../src/projects/wantedItems/text.ts";
import { showsNothing } from "../src/client/visibleText.ts";

describe("wanted item text characters", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(characterCount("🚀".repeat(61))).toBe(61);
    expect(characterCount("🚀".repeat(4))).toBe(4);
    expect(characterCount("🚀".repeat(2001))).toBe(2001);
    expect(characterCount("Document the CLI flags")).toBe(22);
  });
});

describe("showsNothing", () => {
  it("treats format characters alone as nothing visible, while real text still shows", () => {
    for (const invisible of ["\u200b", "\u2060", "\u00ad", "\u061c", "\u202e", "\u200d", "\ufe0f", " \u200b\u2060 "]) {
      expect(showsNothing(invisible)).toBe(true);
    }
    expect(showsNothing("a")).toBe(false);
    expect(showsNothing("\u200ba")).toBe(false);
  });
});
