// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { describe, expect, it } from "vitest";
import { characterCount } from "../src/projects/wantedItems/text.ts";

describe("wanted item title characters", () => {
  it("counts a title of only invisible characters as no title", () => {
    expect(characterCount("\u200d".repeat(8))).toBe(0);
    expect(characterCount("\u0301\ufe0f\u2800\u3164")).toBe(0);
  });

  it("keeps counting a visible title by code points", () => {
    expect(characterCount("Fix the parser")).toBe(14);
    expect(characterCount("\u{1f680}\u{1f680}")).toBe(2);
  });
});
