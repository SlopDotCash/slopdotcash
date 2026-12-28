// spec/backend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog feed description", () => {
  it("escapes a summary once, like the title", () => {
    const xml = feedXml(
      [
        {
          slug: "points-and-payouts",
          title: "Points & payouts",
          summary: "Points & payouts for a < b",
          authorName: "Slop",
          publishedAt: "2026-12-28T00:00:00.000Z",
          updatedAt: "2026-12-28T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      10,
    );
    expect(xml).toContain("<title>Points &amp; payouts</title>");
    expect(xml).toContain("<description>Points &amp; payouts for a &lt; b</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
