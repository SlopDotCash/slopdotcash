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

describe("blog article text", () => {
  it("a link whose address holds parentheses leaves only its label", () => {
    expect(articleBody("Read [the guide](https://example.com/a_(b)) today.")).toBe("Read the guide today.");
  });

  it("a link whose address nests parentheses twice or escapes them leaves only its label", () => {
    expect(articleBody("Read [the guide](https://example.com/a_((b))) today.")).toBe("Read the guide today.");
    expect(articleBody(String.raw`Read [the guide](https://example.com/a_\(b\)) today.`)).toBe("Read the guide today.");
  });

  it("keeps ordinary links and marks as their text", () => {
    expect(articleBody("Read [the guide](https://example.com/a) today.")).toBe("Read the guide today.");
    expect(articleBody("**bold** and `code **x**`")).toBe("bold and code **x**");
  });
});
