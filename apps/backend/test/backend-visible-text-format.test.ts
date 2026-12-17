// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"; spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("text that shows nothing", () => {
  it("counts format characters as nothing visible", () => {
    expect(showsNothing("\u200b")).toBe(true);
    expect(showsNothing("\u2060")).toBe(true);
    expect(showsNothing("\u00ad")).toBe(true);
    expect(showsNothing("\u200b\u200d")).toBe(true);
    expect(showsNothing("")).toBe(true);
    expect(showsNothing("a")).toBe(false);
    expect(showsNothing("\u200ba")).toBe(false);
  });
});
