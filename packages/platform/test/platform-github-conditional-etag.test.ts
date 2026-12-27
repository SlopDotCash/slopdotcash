// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { conditionalGitHub } from "../src/testing/github/conditional.ts";

describe("conditionalGitHub validators", () => {
  it("answers 304 for a weak, listed, or star If-None-Match naming the current ETag", async () => {
    const github = conditionalGitHub(async () => new Response("page", { status: 200 }), "Wed, 01 Jan 2025 00:00:00 GMT");
    const first = await github.fetch(new Request("https://api.github.com/repos/a/b"));
    const etag = first.headers.get("etag");
    expect(etag).not.toBeNull();
    for (const sent of [`W/${etag}`, `"other", ${etag}`, "*"]) {
      const answer = await github.fetch(new Request("https://api.github.com/repos/a/b", { headers: { "if-none-match": sent } }));
      expect(answer.status).toBe(304);
    }
    const miss = await github.fetch(new Request("https://api.github.com/repos/a/b", { headers: { "if-none-match": '"other"' } }));
    expect(miss.status).toBe(200);
  });
});
