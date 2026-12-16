// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog feed", () => {
  it("escapes a summary once, so a reader shows the summary itself", () => {
    const xml = feedXml([{
      slug: "how-slop-works",
      title: "How Slop works",
      summary: "Points & <prizes> for \"accepted\" work.",
      authorName: "Slop",
      publishedAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
      cover: null,
      video: null,
    }], 50);
    expect(xml).toContain("<description>Points &amp; &lt;prizes&gt; for &quot;accepted&quot; work.</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
