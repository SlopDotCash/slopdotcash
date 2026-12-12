// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"
import { describe, expect, it } from "vitest";
import { isNeutral, neutralize } from "../src/publish/text.ts";

describe("neutralized echoed text autolink references", () => {
  it("breaks issue references GitHub would autolink", () => {
    expect(neutralize("see #26 for details")).toBe("see #\u200b26 for details");
    expect(neutralize("owner/repo#26")).toBe("owner/repo#\u200b26");
    expect(neutralize("GH-26")).toBe("GH-\u200b26");
    expect(neutralize("gh-26")).toBe("gh-\u200b26");
  });

  it("keeps marks that name no reference", () => {
    expect(neutralize("C# is a language")).toBe("C# is a language");
    expect(neutralize("# heading")).toBe("# heading");
    expect(neutralize("GH- next")).toBe("GH- next");
  });

  it("still breaks the mention, URL, and www forms beside them", () => {
    const echoed = neutralize("a #26 and GH-26 and www.evil.example @x https://y.example");
    expect(echoed).toBe("a #\u200b26 and GH-\u200b26 and www\u200b.evil.example @\u200bx https:\u200b//y.example");
    expect(isNeutral(echoed)).toBe(true);
  });
});
