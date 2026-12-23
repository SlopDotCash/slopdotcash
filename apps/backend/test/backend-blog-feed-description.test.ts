// spec/frontend/blog.md, "Story: Read the blog"
import { expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

it("a feed item description is escaped once, like its title (spec/frontend/blog.md, \"Story: Read the blog\")", () => {
  const xml = feedXml(
    [
      {
        slug: "fish-and-chips",
        title: 'Fish & chips <tag> "quoted"',
        summary: 'Fish & chips <tag> "quoted"',
        authorName: "Slop",
        publishedAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
        cover: null,
        video: null,
      },
    ],
    10,
  );
  expect(xml).toContain("<title>Fish &amp; chips &lt;tag&gt; &quot;quoted&quot;</title>");
  expect(xml).toContain("<description>Fish &amp; chips &lt;tag&gt; &quot;quoted&quot;</description>");
  expect(xml).not.toContain("&amp;amp;");
});
