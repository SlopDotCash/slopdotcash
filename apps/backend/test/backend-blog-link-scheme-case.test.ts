// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

const citation = 'spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"';

function articleBody(text: string): string {
  const parsed = JSON.parse(postingJson({
    id: "post-1",
    slug: "guide-post",
    title: "Guide",
    summary: "Summary",
    authorName: "Slop",
    body: [{ kind: "paragraph", text }],
    status: "published",
    everPublished: true,
    revision: 1,
    publishedAt: "2027-01-01T00:00:00.000Z",
    updatedAt: "2027-01-01T00:00:00.000Z",
    cover: null,
    video: null,
  })) as { readonly articleBody: string };
  return parsed.articleBody;
}

describe("postingJson link scheme case", () => {
  it(`reads a link label whatever case the https scheme is spelled in (${citation})`, () => {
    expect(articleBody("See [guide](https://example.com/x) now")).toBe("See guide now");
    expect(articleBody("See [guide](HTTPS://example.com/x) now")).toBe("See guide now");
    expect(articleBody("See [guide](Https://example.com/x) now")).toBe("See guide now");
  });

  it(`keeps a non-https link as written (${citation})`, () => {
    expect(articleBody("See [guide](http://example.com/x) now")).toBe("See [guide](http://example.com/x) now");
    expect(articleBody("See [guide](httpſ://example.com/x) now")).toBe("See [guide](httpſ://example.com/x) now");
  });
});
