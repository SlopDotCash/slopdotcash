// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";

import { postingJson } from "../src/blog/feed.ts";

describe("blog posting text", () => {
  it("reads a quote as its words, like a paragraph", () => {
    const post = {
      id: "post-1",
      slug: "hello-world",
      title: "Hello",
      summary: "A summary.",
      authorName: "Slop",
      status: "published" as const,
      everPublished: true,
      revision: 1,
      publishedAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
      cover: null,
      video: null,
      body: [
        { kind: "paragraph" as const, text: "A **bold** [link](https://example.com) word" },
        {
          kind: "quote" as const,
          text: "A **bold** [link](https://example.com) and `code` word",
          cite: "Someone",
        },
        { kind: "code" as const, text: "const x = '**keep**';", language: "ts" },
      ],
    };

    expect(JSON.parse(postingJson(post)).articleBody).toBe(
      "A bold link word\n\nA bold link and code word\n\nconst x = '**keep**';",
    );
  });
});
