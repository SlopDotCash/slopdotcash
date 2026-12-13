// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

const post = {
  slug: "fish-and-chips",
  title: "Fish & Chips",
  summary: "Fish & Chips <3 \"quoted\"",
  authorName: "Slop",
  publishedAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  cover: null,
  video: null,
};

describe("blog feed item description", () => {
  it("escapes the summary once, like the title", () => {
    const feed = feedXml([post], 10);
    expect(feed).toContain("<title>Fish &amp; Chips</title>");
    expect(feed).toContain("<description>Fish &amp; Chips &lt;3 &quot;quoted&quot;</description>");
    expect(feed).not.toContain("&amp;amp;");
    expect(feed).not.toContain("&amp;lt;");
  });
});
