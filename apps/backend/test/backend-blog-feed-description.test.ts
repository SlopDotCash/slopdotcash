// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog RSS feed", () => {
  it(`escapes a summary once so readers show its text (spec/frontend/blog.md, "Story: Read the blog")`, () => {
    const xml = feedXml([{ slug: "fish", title: "Fish", summary: "Fish & Chips <today>", authorName: "Slop", publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", cover: null, video: null }], 10);
    expect(xml).toContain("<description>Fish &amp; Chips &lt;today&gt;</description>");
    expect(xml).not.toContain("&amp;amp;");
  });
});
