// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

function articleBody(text: string): string {
  const post = {
    id: "1",
    slug: "nested-marks",
    title: "Nested marks",
    summary: "Summary",
    authorName: "Slop",
    status: "published",
    everPublished: true,
    revision: 1,
    publishedAt: "2026-12-27T00:00:00.000Z",
    updatedAt: "2026-12-27T00:00:00.000Z",
    cover: null,
    video: null,
    body: [{ kind: "paragraph", text }],
  } as const;
  return JSON.parse(postingJson(post)).articleBody;
}

describe("blog articleBody plain text", () => {
  it("strips inline marks nested inside other inline marks", () => {
    expect(articleBody("Read **[the guide](https://slop.cash/blog)** now")).toBe("Read the guide now");
    expect(articleBody("Read [**the guide**](https://slop.cash/blog) now")).toBe("Read the guide now");
    expect(articleBody("Read *[the guide](https://slop.cash/blog)* now")).toBe("Read the guide now");
    expect(articleBody("Run **`slop check`** today")).toBe("Run slop check today");
    expect(articleBody("Run [`slop check`](https://slop.cash/blog) today")).toBe("Run slop check today");
  });

  it("keeps single marks stripped and code contents literal", () => {
    expect(articleBody("Plain **bold**, *italic*, `code`, [link](https://slop.cash/blog)")).toBe("Plain bold, italic, code, link");
    expect(articleBody("Literal `**not bold**` stays")).toBe("Literal **not bold** stays");
    expect(articleBody("Literal `[not a link](https://slop.cash/blog)` stays")).toBe("Literal [not a link](https://slop.cash/blog) stays");
  });
});
