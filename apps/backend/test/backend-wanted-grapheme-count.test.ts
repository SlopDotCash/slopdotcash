// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { describe, expect, it } from "vitest";
import { characterCount } from "../src/projects/wantedItems/text.ts";

describe("wanted item text characters", () => {
  it("a flag or family emoji is one character in a wanted item", () => {
    expect(characterCount("\u{1f1ee}\u{1f1e9}")).toBe(1);
    expect(characterCount("\u{1f468}\u200d\u{1f469}\u200d\u{1f467}")).toBe(1);
    expect(characterCount("E\u0301lan")).toBe(4);
    expect(characterCount("\u{1f680}".repeat(61))).toBe(61);
  });
});
