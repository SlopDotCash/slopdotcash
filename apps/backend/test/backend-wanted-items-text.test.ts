// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { describe, expect, it } from "vitest";
import { characterCount } from "../src/projects/wantedItems/text.ts";

describe("wanted item text characters", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(characterCount("🚀".repeat(61))).toBe(61);
    expect(characterCount("🚀".repeat(4))).toBe(4);
    expect(characterCount("🚀".repeat(2001))).toBe(2001);
    expect(characterCount("Document the CLI flags")).toBe(22);
  });
});
