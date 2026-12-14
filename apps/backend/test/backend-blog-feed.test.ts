// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

it('The feed description carries the summary escaped once, like the title (spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live")', () => {
  const xml = feedXml([{
    slug: "points-and-prizes",
    title: "Points & prizes",
    summary: "Earn Points & prizes <today>.",
    authorName: "Slop",
    publishedAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    cover: null,
    video: null,
  }], 50);
  expect(xml).toContain("<title>Points &amp; prizes</title>");
  expect(xml).toContain("<description>Earn Points &amp; prizes &lt;today&gt;.</description>");
  expect(xml).not.toContain("&amp;amp;");
});
