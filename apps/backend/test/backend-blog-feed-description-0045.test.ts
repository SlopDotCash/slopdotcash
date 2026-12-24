// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

const post = {
  slug: "fish-and-chips",
  title: "Fish & Chips",
  summary: "Fish & Chips <3",
  authorName: "Slop",
  publishedAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
  cover: null,
  video: null,
};

describe("blog feed", () => {
  it("escapes a post summary once in the feed description (spec/frontend/blog.md, \"Story: Read the blog\")", () => {
    const feed = feedXml([post], 10);
    expect(feed).toContain("<description>Fish &amp; Chips &lt;3</description>");
    expect(feed).not.toContain("&amp;amp;");
    expect(feed).toContain("<title>Fish &amp; Chips</title>");
  });
});
