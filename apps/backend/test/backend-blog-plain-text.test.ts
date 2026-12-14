import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

describe("postingJson articleBody", () => {
  it("strips nested inline marks and image syntax, keeping code spans literal", () => {
    const json = postingJson({
      slug: "post", title: "Post", summary: "s", authorName: "Slop",
      publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", cover: null, video: null,
      body: [{ kind: "paragraph", text: "**bold [link](https://x.example)** and ![alt](https://x.example/i.png) and `code **not bold**`" }],
    } as never);
    const body = (JSON.parse(json) as { articleBody: string }).articleBody;
    expect(body).toBe("bold link and alt and code **not bold**");
  });
});
