import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

describe("GitHub fake search", () => {
  it('excludes a negated keyword or phrase the way GitHub does, and reads a quoted colon as phrase text (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', () => {
    const world = githubFake().world;
    world.addUser({ id: 900011, login: "maintainer" });
    world.addRepo({ id: 4011, owner: "maintainer", name: "app" });
    world.addIssue({ repo: "maintainer/app", number: 1, author: "maintainer", title: "fix login crash" });
    world.addIssue({ repo: "maintainer/app", number: 2, author: "maintainer", title: "fix login spam" });
    world.addIssue({ repo: "maintainer/app", number: 3, author: "maintainer", title: "docs update", body: "mentions login here" });
    const numbers = (query: string) => world.search(query, () => true).map((item) => item.number).sort((a, b) => a - b);
    expect(numbers("login")).toEqual([1, 2, 3]);
    expect(numbers("login -spam")).toEqual([1, 3]);
    expect(numbers("-spam")).toEqual([1, 3]);
    expect(numbers('login -"login spam"')).toEqual([1, 3]);
    expect(numbers('-"login spam"')).toEqual([1, 3]);
    expect(numbers("fix -crash")).toEqual([2]);
    expect(numbers('"fix: login"')).toEqual([]);
    expect(numbers("repo:maintainer/app is:issue -spam")).toEqual([1, 3]);
  });
});
