// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, test } from "vitest";
import { unconditional } from "../src/worker/html.ts";

describe("unconditional shell fetch", () => {
  test('strips range and precondition headers so the shell is never partial or refused (spec/frontend/blog.md, "Story: Read the blog")', () => {
    const request = new Request("https://slop.cash/blog/post", {
      headers: {
        "if-none-match": '"abc"',
        "if-modified-since": "Wed, 01 Jan 2025 00:00:00 GMT",
        range: "bytes=0-99",
        "if-range": '"abc"',
        "if-match": '"stale"',
        "if-unmodified-since": "Wed, 01 Jan 2025 00:00:00 GMT",
        "accept-language": "en",
      },
    });
    const stripped = unconditional(request);
    for (const name of ["if-none-match", "if-modified-since", "range", "if-range", "if-match", "if-unmodified-since"])
      expect(stripped.headers.get(name)).toBeNull();
    expect(stripped.headers.get("accept-language")).toBe("en");
  });
});
