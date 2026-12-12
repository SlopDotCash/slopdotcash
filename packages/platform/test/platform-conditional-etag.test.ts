import { describe, expect, it } from "vitest";
import { conditionalGitHub } from "../src/testing/github/conditional.ts";

describe("conditionalGitHub If-None-Match", () => {
  it("answers 304 for a weak, wildcard, or listed tag that matches the served etag", async () => {
    const github = conditionalGitHub(
      async () => new Response("hello", { status: 200, headers: { "content-type": "application/json" } }),
      "Wed, 01 Jan 2025 00:00:00 GMT",
    );
    const first = await github.fetch(new Request("https://api.github.com/repos/a/b"));
    const etag = first.headers.get("etag");
    expect(first.status).toBe(200);
    expect(etag).not.toBeNull();
    for (const sent of [`W/${etag}`, "*", `"other", ${etag}`]) {
      const answer = await github.fetch(
        new Request("https://api.github.com/repos/a/b", { headers: { "if-none-match": sent } }),
      );
      expect(answer.status).toBe(304);
    }
    const stale = await github.fetch(
      new Request("https://api.github.com/repos/a/b", { headers: { "if-none-match": '"stale"' } }),
    );
    expect(stale.status).toBe(200);
  });
});
