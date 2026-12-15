// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"; spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog RSS feed description escaping", () => {
  it("escapes a summary once, like the title, not twice", () => {
    const xml = feedXml(
      [
        {
          slug: "points-and-prizes",
          title: "Points & <prizes>",
          summary: "Points & <prizes> for contributors",
          authorName: "Slop",
          publishedAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      10,
    );
    expect(xml).toContain("<title>Points &amp; &lt;prizes&gt;</title>");
    expect(xml).toContain("<description>Points &amp; &lt;prizes&gt; for contributors</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
