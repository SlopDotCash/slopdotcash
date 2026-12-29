// spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

describe("blog posting plain text", () => {
  it("strips inline marks nested inside a link label or emphasis, but keeps code literal", () => {
    const post = {
      slug: "guide",
      title: "Guide",
      summary: "Summary",
      authorName: "Slop",
      publishedAt: "2026-12-28T00:00:00.000Z",
      updatedAt: "2026-12-28T00:00:00.000Z",
      cover: null,
      video: null,
      body: [
        { kind: "paragraph", text: "See [**the guide**](https://example.org) and **a `b` c**." },
        { kind: "paragraph", text: "Literal `a **b** c` stays." },
      ],
    } as unknown as Parameters<typeof postingJson>[0];
    const posting = JSON.parse(postingJson(post)) as { articleBody: string };
    expect(posting.articleBody).toBe("See the guide and a b c.\n\nLiteral a **b** c stays.");
  });
});
