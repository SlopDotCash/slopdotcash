// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

function articleBody(text: string): string {
  const posting = JSON.parse(postingJson({
    id: "post-1",
    slug: "guide",
    title: "Guide",
    summary: "A guide.",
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
}

describe("blog article body text", () => {
  it("strips marks nested inside a link label", () => {
    expect(articleBody("Read [**the guide**](https://example.com/a) today.")).toBe("Read the guide today.");
    expect(articleBody("**[the guide](https://example.com/a)**")).toBe("the guide");
  });

  it("keeps ordinary marks and code text as their text", () => {
    expect(articleBody("**bold** and `code **x**`")).toBe("bold and code **x**");
    expect(articleBody("Read [the guide](https://example.com/a) today.")).toBe("Read the guide today.");
  });
});
