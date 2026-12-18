// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog feed description", () => {
  it("escapes the summary once, like the title", () => {
    const xml = feedXml(
      [
        {
          slug: "fish-and-chips",
          title: "Fish & Chips <3",
          summary: "Fish & Chips <3",
          authorName: "Slop",
          publishedAt: "2026-12-18T00:00:00.000Z",
          updatedAt: "2026-12-18T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      10,
    );
    expect(xml).toContain("<title>Fish &amp; Chips &lt;3</title>");
    expect(xml).toContain("<description>Fish &amp; Chips &lt;3</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
