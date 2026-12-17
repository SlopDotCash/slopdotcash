// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

describe("blog posting plain text", () => {
  it("reads a link whose address carries parentheses as its label alone", () => {
    const posting = JSON.parse(postingJson({
      id: "post-1",
      slug: "parentheses",
      title: "Parentheses",
      summary: "A summary",
      authorName: "Slop",
      body: [{ kind: "paragraph", text: "See [the article](https://en.wikipedia.org/wiki/Foo_(bar)) for details." }],
      status: "published",
      everPublished: true,
      revision: 1,
      publishedAt: "2026-12-18T00:00:00.000Z",
      updatedAt: "2026-12-18T00:00:00.000Z",
      cover: null,
      video: null,
    })) as { readonly articleBody: string };
    expect(posting.articleBody).toBe("See the article for details.");
  });
});
