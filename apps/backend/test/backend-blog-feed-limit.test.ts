// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

const post = (slug: string) => ({
  slug,
  title: slug,
  summary: slug,
  authorName: "Slop",
  publishedAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  cover: null,
  video: null,
});

describe("blog feed limit", () => {
  it("keeps a whole number of posts, and none for a negative limit", () => {
    const posts = [post("one"), post("two"), post("three")];
    expect(feedXml(posts, -1)).not.toContain("<item>");
    expect(feedXml(posts, 1.9).match(/<item>/gu)).toHaveLength(1);
    expect(feedXml(posts, 2).match(/<item>/gu)).toHaveLength(2);
  });
});
