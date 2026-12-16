// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

describe("blog posting article body", () => {
  it("reads a quote's inline marks as plain text, as the page renders them", () => {
    const posting = JSON.parse(postingJson({
      id: "post-1",
      slug: "quoted-post",
      title: "Quoted post",
      summary: "A post with a quote.",
      authorName: "Slop",
      body: [
        { kind: "paragraph", text: "Before **bold**." },
        { kind: "quote", text: "A **bold** and *italic* `code` [link](https://example.com) quote.", cite: "" },
        { kind: "code", language: "", text: "const marked = \"**kept**\";" },
      ],
      status: "published",
      everPublished: true,
      revision: 1,
      publishedAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
      cover: null,
      video: null,
    })) as { articleBody: string };

    expect(posting.articleBody).toBe([
      "Before bold.",
      "A bold and italic code link quote.",
      "const marked = \"**kept**\";",
    ].join("\n\n"));
  });
});
