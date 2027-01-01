// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog RSS feed", () => {
  it("escapes a post summary once, like its title", () => {
    const xml = feedXml(
      [
        {
          slug: "hello-world",
          title: "Points & <proof>",
          summary: "Points & <proof> for contributors",
          authorName: "Slop",
          publishedAt: "2027-01-01T00:00:00.000Z",
          updatedAt: "2027-01-01T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      50,
    );
    expect(xml).toContain("<title>Points &amp; &lt;proof&gt;</title>");
    expect(xml).toContain("<description>Points &amp; &lt;proof&gt; for contributors</description>");
    expect(xml).not.toContain("&amp;amp;");
  });
});
