// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { describe, expect, it } from "vitest";
import { characterCount, showsSomething } from "../src/projects/wantedItems/text.ts";

describe("wanted item text characters", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(characterCount("🚀".repeat(61))).toBe(61);
    expect(characterCount("🚀".repeat(4))).toBe(4);
    expect(characterCount("🚀".repeat(2001))).toBe(2001);
    expect(characterCount("Document the CLI flags")).toBe(22);
  });
});

describe("wanted item text visibility", () => {
  it("a title or description of only blank-looking characters shows nothing", () => {
    expect(showsSomething("\u2800\u2800")).toBe(false);
    expect(showsSomething("\u3164\u3164")).toBe(false);
    expect(showsSomething("\u0301\ufe0f")).toBe(false);
    expect(showsSomething("Document the CLI flags")).toBe(true);
    expect(showsSomething("\u{1f680}")).toBe(true);
  });
});
