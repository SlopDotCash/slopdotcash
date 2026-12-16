import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";
describe("github fake scripted failures", () => {
  it("a global match expression matches the same request twice", async () => {
    const fake = githubFake();
    fake.failNext(/\/rate_limit/gu, { status: 503 });
    fake.failNext(/\/rate_limit/gu, { status: 503 });
    expect((await fake.fetch("https://api.github.com/rate_limit")).status).toBe(503);
    expect((await fake.fetch("https://api.github.com/rate_limit")).status).toBe(503);
    expect((await fake.fetch("https://api.github.com/rate_limit")).status).toBe(200);
  });
});
