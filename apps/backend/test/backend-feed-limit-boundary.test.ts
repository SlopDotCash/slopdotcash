// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

const post = (slug: string) => ({
  slug,
  title: slug,
  summary: "s",
  authorName: "a",
  publishedAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  cover: null,
  video: null,
});
const posts = [post("one"), post("two"), post("three")];
const items = (limit: number) => (feedXml(posts, limit).match(/<item>/g) ?? []).length;

describe("blog feed limit", () => {
  it("shows the counted number of live posts", () => {
    expect(items(2)).toBe(2);
    expect(items(0)).toBe(0);
  });

  it("shows none for an unmeasurable limit", () => {
    expect(items(-1)).toBe(0);
    expect(items(Number.NaN)).toBe(0);
    expect(items(1.5)).toBe(0);
    expect(items(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
