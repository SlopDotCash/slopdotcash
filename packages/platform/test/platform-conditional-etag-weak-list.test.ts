import { describe, expect, it } from "vitest";
import { conditionalGitHub } from "../src/testing/github/conditional.ts";
describe("conditional github etag", () => {
  it("a weak, listed or star etag answers not modified", async () => {
    const fake = conditionalGitHub(async () => new Response("body", { status: 200 }), "Wed, 01 Jan 2025 00:00:00 GMT");
    const first = await fake.fetch(new Request("https://api.github.com/repos/a/b"));
    const etag = first.headers.get("etag") ?? "";
    expect(etag).not.toBe("");
    for (const sent of [`W/${etag}`, `"other", ${etag}`, "*"]) {
      const answer = await fake.fetch(new Request("https://api.github.com/repos/a/b", { headers: { "if-none-match": sent } }));
      expect(answer.status).toBe(304);
    }
    const miss = await fake.fetch(new Request("https://api.github.com/repos/a/b", { headers: { "if-none-match": '"other"' } }));
    expect(miss.status).toBe(200);
  });
});
