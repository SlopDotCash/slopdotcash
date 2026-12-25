// spec/backend/blog.md, "A post is stored in the `blog_posts` D1 table"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

describe("blog inline link scheme case", () => {
  it("an uppercase HTTPS scheme is still an inline link in the article text", () => {
    const json = postingJson({
      id: "post-1",
      slug: "scheme-case",
      title: "Scheme case",
      summary: "Summary",
      authorName: "Slop",
      body: [{ kind: "paragraph", text: "Read [the docs](HTTPS://example.com/docs) and [plain](https://example.com/plain)." }],
      status: "published",
      everPublished: true,
      revision: 1,
      publishedAt: "2026-12-26T00:00:00.000Z",
      updatedAt: "2026-12-26T00:00:00.000Z",
      cover: null,
      video: null,
    });
    expect(JSON.parse(json).articleBody).toBe("Read the docs and plain.");
  });
});
