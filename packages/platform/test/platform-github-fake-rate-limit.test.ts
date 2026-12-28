import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

describe("GitHub fake rate limits", () => {
  it('reports the search bucket limit when a search is exhausted (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.failNext("GET /search/issues", { rateLimit: { secondary: false, retryAfterSeconds: 60 } });
    const response = await fake.fetch("https://api.github.com/search/issues?q=repo%3Amaintainer%2Fapp");
    expect(response.status).toBe(403);
    expect(response.headers.get("x-ratelimit-resource")).toBe("search");
    expect(response.headers.get("x-ratelimit-limit")).toBe("10");
    expect(response.headers.get("x-ratelimit-used")).toBe("10");
    expect(response.headers.get("x-ratelimit-remaining")).toBe("0");
  });
});
