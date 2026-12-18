// spec/backend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

describe("blog posting JSON", () => {
  it("strips marks nested inside a link label from the article body", () => {
    const post = {
      slug: "bold-label",
      title: "Bold label",
      summary: "Summary",
      authorName: "Slop",
      publishedAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
      cover: null,
      video: null,
      body: [{ kind: "paragraph", text: "See [**bold label**](https://example.com) and *em **strong** end*." }],
    } as unknown as Parameters<typeof postingJson>[0];
    const posting = JSON.parse(postingJson(post)) as { articleBody: string };
    expect(posting.articleBody).toBe("See bold label and em strong end.");
  });
});
