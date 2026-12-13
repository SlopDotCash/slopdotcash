// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog feed description", () => {
  it("escapes a summary once so readers see the summary itself", () => {
    const xml = feedXml(
      [
        {
          slug: "how-slop-works",
          title: "How Slop works",
          summary: "Points & payouts <explained>",
          authorName: "Slop",
          publishedAt: "2026-12-13T00:00:00.000Z",
          updatedAt: "2026-12-13T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      50,
    );
    expect(xml).toContain("<description>Points &amp; payouts &lt;explained&gt;</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
