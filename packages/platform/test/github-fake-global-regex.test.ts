import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

describe("githubFake scripted matchers", () => {
  it("matches a global RegExp the same way on every request", async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 1, login: "owner" });
    fake.world.addRepo({ id: 2, owner: "owner", name: "repo" });
    const pattern = /issues/g;
    fake.failNext(pattern, { status: 503 });
    fake.failNext(pattern, { status: 503 });
    const first = await fake.fetch("https://api.github.com/repos/owner/repo/issues");
    const second = await fake.fetch("https://api.github.com/repos/owner/repo/issues");
    expect(first.status).toBe(503);
    expect(second.status).toBe(503);
  });

  it("keeps the normal cases unchanged", async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 1, login: "owner" });
    fake.world.addRepo({ id: 2, owner: "owner", name: "repo" });
    fake.failNext("issues", { status: 503 });
    const failed = await fake.fetch("https://api.github.com/repos/owner/repo/issues");
    expect(failed.status).toBe(503);
    const ok = await fake.fetch("https://api.github.com/repos/owner/repo/issues");
    expect(ok.status).toBe(200);
  });
});
