import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

const postWith = (text: string) => ({
  id: "post-1",
  slug: "link-parentheses",
  title: "Link parentheses",
  summary: "Summary",
  authorName: "Slop",
  body: [{ kind: "paragraph" as const, text }],
  status: "published" as const,
  everPublished: true,
  revision: 1,
  publishedAt: "2026-12-25T00:00:00.000Z",
  updatedAt: "2026-12-25T00:00:00.000Z",
  cover: null,
  video: null,
});
const articleBody = (text: string): string =>
  (JSON.parse(postingJson(postWith(text))) as { articleBody: string }).articleBody;

describe("blog plain text inline links", () => {
  it("consumes the whole link when the URL contains balanced parentheses", () => {
    expect(articleBody("See [Foo](https://en.wikipedia.org/wiki/Foo_(bar)) end.")).toBe("See Foo end.");
    expect(articleBody("[x](https://example.com/a_(b)/c?d=(e)) tail")).toBe("x tail");
  });

  it("keeps a prose parenthesis around an ordinary link outside it", () => {
    expect(articleBody("([docs](https://example.com/a))")).toBe("(docs)");
    expect(articleBody("[plain](https://example.com) and **bold**")).toBe("plain and bold");
  });
});
