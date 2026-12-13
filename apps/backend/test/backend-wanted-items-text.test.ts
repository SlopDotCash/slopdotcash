// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { describe, expect, it } from "vitest";
import { cleanText } from "../src/projects/feed/text.ts";
import { characterCount } from "../src/projects/wantedItems/text.ts";

describe("wanted item text characters", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(characterCount("🚀".repeat(61))).toBe(61);
    expect(characterCount("🚀".repeat(4))).toBe(4);
    expect(characterCount("🚀".repeat(2001))).toBe(2001);
    expect(characterCount("Document the CLI flags")).toBe(22);
  });
});

describe('feed cleanText line breaks (spec/backend/projectFeed.md, "A stranger\'s post or reply is served only without a moderation label and with text left after cleaning")', () => {
  it("keeps capital E and caret as text and breaks at a next-line character", () => {
    expect(cleanText("Hello Everyone", "kept")).toBe("Hello Everyone");
    expect(cleanText("a^b", "kept")).toBe("a^b");
    expect(cleanText("a\u0085b", "kept")).toBe("a\nb");
  });
});
