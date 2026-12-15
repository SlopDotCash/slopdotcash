// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

const articleBodyOf = (text: string): string => {
  const posting = JSON.parse(postingJson({
    id: "post-1",
    slug: "pc-tools",
    title: "PC Tools",
    summary: "History",
    authorName: "Slop",
    body: [{ kind: "paragraph", text }],
    status: "published",
    everPublished: true,
    revision: 1,
    publishedAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    cover: null,
    video: null,
  })) as { articleBody: string };
  return posting.articleBody;
};

describe("blog article body plain text", () => {
  it(`a link whose address carries balanced parentheses leaves no stray parenthesis (spec/frontend/blog.md, "Story: Read the blog")`, () => {
    expect(articleBodyOf("See [PC Tools](https://en.wikipedia.org/wiki/PC_Tools_(Central_Point_Software)) for history.")).toBe("See PC Tools for history.");
  });

  it(`an ordinary link followed by a parenthesised aside keeps the aside (spec/frontend/blog.md, "Story: Read the blog")`, () => {
    expect(articleBodyOf("See [the record](https://slop.cash/record) (updated weekly).")).toBe("See the record (updated weekly).");
  });
});
