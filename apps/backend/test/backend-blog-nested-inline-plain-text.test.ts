// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

describe("blog posting plain text with nested inline formatting", () => {
  it("strips markers nested inside a link label or emphasis, while code content stays literal", () => {
    const posting = JSON.parse(
      postingJson({
        id: "post-1",
        slug: "nested-inline",
        title: "Nested inline",
        summary: "Nested inline formatting",
        authorName: "Slop",
        body: [{ kind: "paragraph", text: "[**Bold link**](https://example.com) and **a `code` b** and `**literal**`" }],
        status: "published",
        everPublished: true,
        revision: 1,
        publishedAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
        cover: null,
        video: null,
      }),
    ) as { articleBody: string };

    expect(posting.articleBody).toBe("Bold link and a code b and **literal**");
  });
});
