import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

describe("GitHub fake scripted matches", () => {
  it("a global regex queued twice fails two identical requests, not every other one", async () => {
    const fake = githubFake();
    const match = /\/repos\//g;
    fake.failNext(match, { status: 503 });
    fake.failNext(match, { status: 503 });
    const first = await fake.fetch("https://api.github.com/repos/maintainer/app");
    const second = await fake.fetch("https://api.github.com/repos/maintainer/app");
    expect(first.status).toBe(503);
    expect(second.status).toBe(503);
  });
});
