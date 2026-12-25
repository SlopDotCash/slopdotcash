// spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
import { describe, expect, test } from "vitest";
import { unconditional } from "../src/worker/html.ts";

describe("unconditional shell request", () => {
  test("no conditional or range header survives to the shell fetch (spec/backend/blog.md, \"A video post shares its video, and any other post shares its title\")", () => {
    const request = new Request("https://slop.cash/blog/plain-post", {
      headers: {
        "if-match": '"stale"',
        "if-none-match": '"shell"',
        "if-modified-since": "Wed, 01 Jan 2025 00:00:00 GMT",
        "if-unmodified-since": "Wed, 01 Jan 2020 00:00:00 GMT",
        "if-range": '"stale"',
        range: "bytes=0-99",
        accept: "text/html",
      },
    });
    const fetched = unconditional(request);
    expect([...fetched.headers.entries()]).toEqual([["accept", "text/html"]]);
    expect(fetched.url).toBe(request.url);
    expect(fetched.method).toBe("GET");
  });
});
