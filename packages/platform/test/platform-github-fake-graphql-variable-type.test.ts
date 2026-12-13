import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL variable types", () => {
  it('answers a variable value of the wrong declared type with a request error, not executed data (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900098, login: "maintainer" });
    fake.world.addRepo({ id: 4098, owner: "maintainer", name: "app", defaultBranch: "develop" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (body: Record<string, unknown>) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify(body) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as {
        readonly data?: { readonly viewer?: { readonly login: string } };
        readonly errors?: ReadonlyArray<{ readonly message: string }>;
      };
    };
    const show = "query($show: Boolean!) { viewer @include(if: $show) { login } }";
    const mistyped = await ask({ query: show, variables: { show: "yes" } });
    expect(mistyped.data).toBeUndefined();
    expect(mistyped.errors?.map((error) => error.message)).toEqual(["Variable $show has an invalid value."]);
    expect((await ask({ query: show, variables: { show: true } })).data?.viewer?.login).toBe("maintainer");
    const owner = "query($owner: String!, $first: Int!) { repository(owner: $owner, name: \"app\") { pullRequests(first: $first) { totalCount } } }";
    expect((await ask({ query: owner, variables: { owner: 42, first: 1 } })).data).toBeUndefined();
    expect((await ask({ query: owner, variables: { owner: "maintainer", first: 1.5 } })).data).toBeUndefined();
    expect((await ask({ query: owner, variables: { owner: "maintainer", first: 1 } })).errors).toBeUndefined();
    const names = "query($names: [String!]) { viewer { login } }";
    expect((await ask({ query: names, variables: { names: ["app", null] } })).data).toBeUndefined();
    expect((await ask({ query: names, variables: { names: ["app"] } })).data?.viewer?.login).toBe("maintainer");
    expect((await ask({ query: names, variables: { names: "app" } })).data?.viewer?.login).toBe("maintainer");
  });
});
