// spec/backend/projectFeed.md, "A stranger's post or reply is served only without a moderation label and with text left after cleaning"
import { describe, expect, it } from "vitest";
import { showsNothing } from "../src/client/visibleText.ts";

describe("showsNothing", () => {
  it("treats invisible operators and annotation anchors as showing nothing", () => {
    expect(showsNothing("\u2060\u2063\u2064")).toBe(true);
    expect(showsNothing("\ufff9\ufffa\ufffb")).toBe(true);
    expect(showsNothing(" \u2060 ")).toBe(true);
  });

  it("still sees real text beside them", () => {
    expect(showsNothing("a\u2060")).toBe(false);
    expect(showsNothing(".")).toBe(false);
  });
});
