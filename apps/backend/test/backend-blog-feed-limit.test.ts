// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

const post = (slug: string) => ({
  slug, title: slug, summary: "s", authorName: "Slop",
  publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z",
  cover: null, video: null,
});
const posts = [post("one"), post("two"), post("three")];
const items = (xml: string) => xml.split("<item>").length - 1;

describe("blog feed limit", () => {
  it("keeps at most the requested number of posts", () => {
    expect(items(feedXml(posts, 2))).toBe(2);
    expect(items(feedXml(posts, 99))).toBe(3);
  });
  it("a negative or non-finite limit names no posts, not all but the last", () => {
    expect(items(feedXml(posts, -1))).toBe(0);
    expect(items(feedXml(posts, Number.NaN))).toBe(0);
    expect(items(feedXml(posts, Number.POSITIVE_INFINITY))).toBe(0);
  });
});
