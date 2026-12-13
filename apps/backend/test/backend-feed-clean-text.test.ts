// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { cleanText } from "../src/projects/feed/text.ts";

describe("cleanText truncation", () => {
  it("serves nothing when the first grapheme alone exceeds the limit", () => {
    const chain = Array.from({ length: 400 }, () => "\u{1f468}").join("\u200d");
    expect(cleanText(chain, "joined")).toBe("");
    expect(cleanText(chain, "kept")).toBe("");
  });

  it("keeps ordinary truncation and short text", () => {
    expect(cleanText("a".repeat(601), "joined")).toBe(`${"a".repeat(599)}\u2026`);
    expect(cleanText("plain reply", "joined")).toBe("plain reply");
    expect(cleanText("", "joined")).toBe("");
  });
});
