// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog feed description escaping", () => {
  it("escapes a summary containing & and angle brackets exactly once", () => {
    const xml = feedXml(
      [
        {
          slug: "points-and-prizes",
          title: "Points and prizes",
          summary: "Points & <prizes> for contributors",
          authorName: "Slop",
          publishedAt: "2026-12-20T00:00:00.000Z",
          updatedAt: "2026-12-20T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      50,
    );
    expect(xml).toContain("<description>Points &amp; &lt;prizes&gt; for contributors</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
