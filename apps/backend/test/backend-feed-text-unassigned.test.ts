// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { expect, test } from "vitest";
import { cleanText } from "../src/projects/feed/text.ts";

test("unassigned and noncharacter code points leave no feed text", () => {
  expect(cleanText("\u2065\ufdd0\ufffe", "joined")).toBe("");
  expect(cleanText("a\u2065b", "joined")).toBe("ab");
});
