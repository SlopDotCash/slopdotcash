// spec/frontend/blog.md, "Story: Read the blog"
import { expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

it('a feed description is escaped once, like the title (spec/frontend/blog.md, "Story: Read the blog")', () => {
  const xml = feedXml([{
    slug: "fish-and-chips",
    title: "Fish & Chips",
    summary: `Fish & "chips" <today>`,
    authorName: "Real Author",
    publishedAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    cover: null,
    video: null,
  }], 10);
  expect(xml).toContain("<title>Fish &amp; Chips</title>");
  expect(xml).toContain(`<description>Fish &amp; &quot;chips&quot; &lt;today&gt;</description>`);
  expect(xml).not.toContain("&amp;amp;");
  expect(xml).not.toContain("&amp;lt;");
});
