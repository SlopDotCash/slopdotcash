// spec/backend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog feed", () => {
  it("escapes a post summary once, like its title", () => {
    const xml = feedXml(
      [
        {
          slug: "fish-and-chips",
          title: "Fish & Chips <guide>",
          summary: 'Fish & Chips <guide> "quoted"',
          authorName: "Slop",
          publishedAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      10,
    );
    expect(xml).toContain("<title>Fish &amp; Chips &lt;guide&gt;</title>");
    expect(xml).toContain('<description>Fish &amp; Chips &lt;guide&gt; &quot;quoted&quot;</description>');
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
