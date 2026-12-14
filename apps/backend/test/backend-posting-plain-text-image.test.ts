// spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

describe("backend blog posting text", () => {
  it("an image or titled link reads as its words in posting text", () => {
    const post = {
      id: "1", slug: "hello-world", title: "Hello", summary: "Summary", authorName: "Ada",
      body: [{ kind: "paragraph" as const, text: 'See ![the diagram](https://example.com/d.png) and [the guide](https://example.com/g "Guide title") today.' }],
      status: "published" as const, everPublished: true, revision: 1,
      publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", cover: null, video: null,
    };
    const posting = JSON.parse(postingJson(post)) as { articleBody: string };
    expect(posting.articleBody).toBe("See the diagram and the guide today.");
  });
  it("a titled image reads as its alt and unmatched image text stays intact", () => {
    const post = {
      id: "1", slug: "hello-world", title: "Hello", summary: "Summary", authorName: "Ada",
      body: [{ kind: "paragraph" as const, text: '![map](https://example.com/map.png "Map (2026)") and ![draft](see [the guide](https://example.com/g) before publishing)' }],
      status: "published" as const, everPublished: true, revision: 1,
      publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", cover: null, video: null,
    };
    const posting = JSON.parse(postingJson(post)) as { articleBody: string };
    expect(posting.articleBody).toBe("map and ![draft](see the guide before publishing)");
  });
});
