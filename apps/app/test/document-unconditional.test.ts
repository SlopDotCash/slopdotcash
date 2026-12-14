// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, test } from "vitest";
import { unconditional } from "../src/worker/html.ts";

describe("unconditional document request", () => {
  test("drops every conditional header and keeps the rest", () => {
    const request = new Request("https://slop.cash/blog/post", {
      headers: {
        "if-match": '"stale"',
        "if-none-match": '"stale"',
        "if-modified-since": "Wed, 01 Jan 2025 00:00:00 GMT",
        "if-unmodified-since": "Wed, 01 Jan 2025 00:00:00 GMT",
        "if-range": '"stale"',
        accept: "text/html",
      },
    });
    const out = unconditional(request);
    for (const name of ["if-match", "if-none-match", "if-modified-since", "if-unmodified-since", "if-range"]) {
      expect(out.headers.get(name)).toBeNull();
    }
    expect(out.headers.get("accept")).toBe("text/html");
    expect(out.url).toBe("https://slop.cash/blog/post");
  });
});
