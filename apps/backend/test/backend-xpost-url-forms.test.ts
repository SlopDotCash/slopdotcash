// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import { describe, expect, it } from "vitest";
import { fieldsProblem } from "../src/blog/body.ts";

const fields = (url: string) => ({
  slug: "hello-world", title: "Hello", summary: "Summary", authorName: "Ada",
  body: [{ kind: "xpost" as const, url, author: "Ada", text: "hi" }],
  coverMediaId: null,
});

describe("backend blog X post address", () => {
  it("an X post address in its shared form is an X post", () => {
    for (const url of [
      "https://x.com/ada/status/123",
      "https://www.x.com/ada/status/123",
      "https://mobile.twitter.com/ada/status/123",
      "https://x.com/ada/status/123/",
      "https://x.com/ada/status/123?s=20&t=abc",
    ]) expect(fieldsProblem(fields(url))).toBeUndefined();
    expect(fieldsProblem(fields("https://x.com.evil.example/ada/status/123"))).toBeDefined();
    expect(fieldsProblem(fields("https://x.com/ada/status/0123"))).toBeDefined();
  });
});
