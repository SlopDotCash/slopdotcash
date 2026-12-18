// spec/backend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog feed", () => {
  it("escapes a summary once in the RSS description", () => {
    const post = {
      slug: "fish-and-chips",
      title: "Fish & Chips",
      summary: "Fish & Chips <3",
      authorName: "Slop",
      publishedAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
      cover: null,
      video: null,
    } as unknown as Parameters<typeof feedXml>[0][number];
    const xml = feedXml([post], 50);
    expect(xml).toContain("<description>Fish &amp; Chips &lt;3</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
