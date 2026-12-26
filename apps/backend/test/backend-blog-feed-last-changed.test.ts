// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { feedXml, lastChanged } from "../src/blog/feed.ts";

describe("blog feed last-changed ordering", () => {
  it("compares published and updated instants, not their ISO text", () => {
    // 01:00+07:00 is 18:00Z, an hour before the 19:00Z update.
    expect(lastChanged({ publishedAt: "2026-12-27T01:00:00+07:00", updatedAt: "2026-12-26T19:00:00Z" })).toBe("2026-12-26T19:00:00Z");
    expect(lastChanged({ publishedAt: "2026-12-26T19:00:00Z", updatedAt: "2026-12-27T01:00:00+07:00" })).toBe("2026-12-26T19:00:00Z");
    expect(lastChanged({ publishedAt: "2026-12-26T10:00:00Z", updatedAt: "2026-12-26T12:00:00Z" })).toBe("2026-12-26T12:00:00Z");
    expect(lastChanged({ publishedAt: null, updatedAt: "2026-12-26T12:00:00Z" })).toBe("2026-12-26T12:00:00Z");
  });

  it("builds the feed date from the latest instant across offset forms", () => {
    const post = (slug: string, publishedAt: string) => ({
      slug, title: slug, summary: "s", authorName: "Slop",
      publishedAt, updatedAt: publishedAt, cover: null, video: null,
    });
    const xml = feedXml([
      post("offset", "2026-12-27T01:00:00+07:00"),
      post("utc", "2026-12-26T19:00:00Z"),
    ], 50);
    expect(xml).toContain("<lastBuildDate>Sat, 26 Dec 2026 19:00:00 GMT</lastBuildDate>");
  });
});
