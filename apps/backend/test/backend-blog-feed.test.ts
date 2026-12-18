import { describe, expect, it } from "vitest";
import { feedXml, postingJson } from "../src/blog/feed.ts";

const post = {
  slug: "hello",
  title: "Hello",
  summary: 'Tom & "Jerry" <3',
  authorName: "Slop",
  publishedAt: "2026-12-18T00:00:00.000Z",
  updatedAt: "2026-12-18T00:00:00.000Z",
  cover: null,
  video: null,
};

describe("blog feed and article body", () => {
  it("escapes the RSS description once", () => {
    expect(feedXml([post], 10)).toContain("<description>Tom &amp; &quot;Jerry&quot; &lt;3</description>");
  });

  it("reads quote marks, parenthesised link urls and bold asterisks as their words", () => {
    const body = [
      { kind: "quote", text: "a **bold *italic* end** [wiki](https://en.wikipedia.org/wiki/A_(b))", cite: "" },
      { kind: "paragraph", text: "**a * b** and [wiki](https://en.wikipedia.org/wiki/A_(b)) end" },
    ] as never;
    const article = JSON.parse(postingJson({ ...post, body } as never)) as { articleBody: string };
    expect(article.articleBody).toBe("a bold *italic* end wiki\n\na * b and wiki end");
  });
});
