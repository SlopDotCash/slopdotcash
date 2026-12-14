import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

describe("feedXml", () => {
  it("escapes the description once, like the title", () => {
    const xml = feedXml([{
      slug: "fish", title: "Fish & Chips", summary: "Fish & Chips <b>now</b>", authorName: "Slop",
      publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", cover: null, video: null,
    }], 10);
    expect(xml).toContain("<description>Fish &amp; Chips &lt;b&gt;now&lt;/b&gt;</description>");
    expect(xml).not.toContain("&amp;amp;");
  });
});
