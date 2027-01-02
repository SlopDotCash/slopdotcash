// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog RSS feed", () => {
  it("escapes a summary once, like the title, instead of showing entity text", () => {
    const xml = feedXml(
      [
        {
          slug: "fish-and-chips",
          title: "Fish & Chips",
          summary: "Fish & Chips <3",
          authorName: "Slop",
          publishedAt: "2027-01-01T00:00:00.000Z",
          updatedAt: "2027-01-01T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      10,
    );
    expect(xml).toContain("<title>Fish &amp; Chips</title>");
    expect(xml).toContain("<description>Fish &amp; Chips &lt;3</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
