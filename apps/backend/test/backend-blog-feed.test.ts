// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("the blog feed", () => {
  it("escapes a summary once, so readers see the summary itself", () => {
    const xml = feedXml([{ slug: "fish", title: "Fish", summary: "Fish & Chips <3", authorName: "Slop", publishedAt: "2026-12-31T00:00:00.000Z", updatedAt: "2026-12-31T00:00:00.000Z", cover: null, video: null }], 10);
    expect(xml).toContain("<description>Fish &amp; Chips &lt;3</description>");
    expect(xml).not.toContain("&amp;amp;");
  });
});
