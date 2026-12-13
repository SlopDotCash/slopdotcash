import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

describe("GitHub fake raw branch names", () => {
  it("serves a file from a branch whose name contains a slash, by that name and as refs/heads", async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900013, login: "maintainer" });
    fake.world.addRepo({ id: 4013, owner: "maintainer", name: "app", files: { "a.txt": "main\n" } });
    fake.world.addCommit("maintainer/app", { branch: "feature/foo", parents: [], files: { "a.txt": "slash\n" } });
    const slash = await fake.fetch("https://raw.githubusercontent.com/maintainer/app/feature/foo/a.txt");
    expect(slash.status).toBe(200);
    expect(await slash.text()).toBe("slash\n");
    const qualified = await fake.fetch("https://raw.githubusercontent.com/maintainer/app/refs/heads/feature/foo/a.txt");
    expect(qualified.status).toBe(200);
    expect(await qualified.text()).toBe("slash\n");
    const main = await fake.fetch("https://raw.githubusercontent.com/maintainer/app/main/a.txt");
    expect(main.status).toBe(200);
    expect(await main.text()).toBe("main\n");
    expect((await fake.fetch("https://raw.githubusercontent.com/maintainer/app/feature/foo/missing.txt")).status).toBe(404);
  });
});
