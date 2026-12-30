// spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog feed description", () => {
  it("escapes a post summary once, like its title", () => {
    const xml = feedXml(
      [
        {
          slug: "fees-and-payouts",
          title: "Fees & <payouts>",
          summary: "Fees & <payouts>",
          authorName: "Slop",
          publishedAt: "2026-12-30T00:00:00.000Z",
          updatedAt: "2026-12-30T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      10,
    );
    expect(xml).toContain("<title>Fees &amp; &lt;payouts&gt;</title>");
    expect(xml).toContain("<description>Fees &amp; &lt;payouts&gt;</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
