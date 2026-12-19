// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("blog feed description escaping", () => {
  it("escapes the summary once so readers show the text, not its entities", () => {
    const xml = feedXml(
      [
        {
          slug: "fish",
          title: "Fish",
          summary: "Fish & Chips <tag>",
          authorName: "Slop",
          publishedAt: "2026-12-19T00:00:00.000Z",
          updatedAt: "2026-12-19T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      10,
    );
    expect(xml).toContain("<description>Fish &amp; Chips &lt;tag&gt;</description>");
    expect(xml).not.toContain("&amp;amp;");
    expect(xml).not.toContain("&amp;lt;");
  });
});
