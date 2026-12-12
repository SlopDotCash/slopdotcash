import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

interface SearchAnswer {
  readonly data: {
    readonly search: {
      readonly issueCount: number;
      readonly totalCount: number;
      readonly nodes: ReadonlyArray<{ readonly number: number }>;
      readonly pageInfo: { readonly hasNextPage: boolean };
    };
  };
}

describe("GitHub fake search totals", () => {
  it('reports every match in issueCount past the 1000-result cap, the way GitHub and the REST fake do (spec/slopbot/valueEvidence.md, "Accepted-commit census pages past the GraphQL limit through compare and refuses an overflow")', async () => {
    const fake = githubFake();
    const world = fake.world;
    world.addUser({ id: 900021, login: "maintainer" });
    world.addRepo({ id: 4021, owner: "maintainer", name: "app" });
    for (let number = 1; number <= 1001; number += 1) {
      world.addIssue({ repo: "maintainer/app", number, author: "maintainer", title: `cap probe ${number}` });
    }
    world.addIssue({ repo: "maintainer/app", number: 2001, author: "maintainer", title: "unique needle" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const search = async (query: string) => {
      const response = await fake.fetch(`${api}/graphql`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          query: "query($q: String!) { search(query: $q, type: ISSUE, first: 2) { issueCount totalCount nodes { ... on Issue { number } } pageInfo { hasNextPage } } }",
          variables: { q: query },
        }),
      });
      expect(response.status).toBe(200);
      return ((await response.json()) as SearchAnswer).data.search;
    };

    const capped = await search("repo:maintainer/app cap");
    expect(capped.issueCount).toBe(1001);
    expect(capped.totalCount).toBe(1001);
    expect(capped.nodes).toHaveLength(2);
    expect(capped.pageInfo.hasNextPage).toBe(true);

    const exact = await search("repo:maintainer/app needle");
    expect(exact.issueCount).toBe(1);
    expect(exact.totalCount).toBe(1);
    expect(exact.pageInfo.hasNextPage).toBe(false);

    const rest = await fake.fetch(`${api}/search/issues?q=${encodeURIComponent("repo:maintainer/app cap")}&per_page=1`, { headers });
    expect(rest.status).toBe(200);
    expect(((await rest.json()) as { total_count: number }).total_count).toBe(1001);
  });
});
