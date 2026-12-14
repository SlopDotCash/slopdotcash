// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"; spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { replyTextOf } from "../src/bluesky/replyText.ts";
import { showsNothing } from "../src/client/visibleText.ts";
import { cleanText } from "../src/projects/feed/text.ts";

const invisible = ["\uFFFC", "\uFFF0", "\uFFF8", "\uFFF9", "\uFFFB", "\uFDD0", "\uFDEF", "\uFFFE", "\uFFFF", "\u{1FFFE}", "\u{1FFFF}", "\u{10FFFE}", "\u{10FFFF}"];

describe("visible text", () => {
  it("treats noncharacters, specials and the object replacement character as showing nothing", () => {
    for (const text of invisible) {
      expect(showsNothing(text)).toBe(true);
      expect(replyTextOf(text)).toEqual({ kind: "refused", reason: "empty" });
      expect(cleanText(text, "kept")).toBe("");
    }
    expect(showsNothing("\u2800")).toBe(true);
    expect(showsNothing("a")).toBe(false);
    expect(showsNothing("🚀")).toBe(false);
    expect(showsNothing("a\uFFFE")).toBe(false);
    expect(replyTextOf("hello")).toEqual({ kind: "accepted", text: "hello" });
    expect(cleanText("hello", "kept")).toBe("hello");
  });
});
