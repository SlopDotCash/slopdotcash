// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, test } from "vitest";
import { unconditional } from "../src/worker/html.ts";

describe("unconditional document request", () => {
  test('A blog document is fetched whole, without any conditional or range header the reader sent (spec/frontend/blog.md, "Story: Read the blog")', () => {
    const request = new Request("https://slop.cash/blog/a-post", {
      headers: {
        "if-match": '"shell"',
        "if-none-match": '"shell"',
        "if-modified-since": "Wed, 01 Jan 2025 00:00:00 GMT",
        "if-unmodified-since": "Wed, 01 Jan 2025 00:00:00 GMT",
        "if-range": '"shell"',
        range: "bytes=0-99",
        accept: "text/html",
      },
    });
    const fetched = unconditional(request);
    for (const name of ["if-match", "if-none-match", "if-modified-since", "if-unmodified-since", "if-range", "range"]) {
      expect(fetched.headers.get(name)).toBeNull();
    }
    expect(fetched.headers.get("accept")).toBe("text/html");
    expect(fetched.url).toBe(request.url);
  });
});
