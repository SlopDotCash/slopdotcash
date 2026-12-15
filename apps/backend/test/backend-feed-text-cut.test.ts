// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { cleanText } from "../src/projects/feed/text.ts";

describe("project feed text cut", () => {
  it("a single grapheme wider than the limit leaves no text, not an ellipsis", () => {
    const family = "\u{1f468}\u200d\u{1f469}\u200d\u{1f467}\u200d\u{1f466}";
    const huge = Array.from({ length: 5000 }, () => family).join("\u200d");
    expect(cleanText(huge, "joined")).toBe("");
    expect(cleanText(huge, "kept")).toBe("");
  });

  it("ordinary long text still truncates with its content", () => {
    const cleaned = cleanText(`hello ${"b".repeat(5000)}`, "joined");
    expect(cleaned.startsWith("hello b")).toBe(true);
    expect(cleaned.endsWith("\u2026")).toBe(true);
    expect(cleanText("short post", "joined")).toBe("short post");
  });
});
