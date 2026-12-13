import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL required variables", () => {
  it('answers a missing or null non-null variable with a request error, not executed data (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900097, login: "maintainer" });
    fake.world.addRepo({ id: 4097, owner: "maintainer", name: "app", defaultBranch: "develop" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (body: Record<string, unknown>) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify(body) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as {
        readonly data?: { readonly viewer?: { readonly login: string }; readonly repository?: { readonly pullRequests: { readonly totalCount: number } } };
        readonly errors?: ReadonlyArray<{ readonly message: string }>;
      };
    };
    const show = "query($show: Boolean!) { viewer @include(if: $show) { login } }";
    const missing = await ask({ query: show, variables: {} });
    expect(missing.data).toBeUndefined();
    expect(missing.errors?.map((error) => error.message)).toEqual(["Variable $show was not provided."]);
    const nulled = await ask({ query: show, variables: { show: null } });
    expect(nulled.data).toBeUndefined();
    expect(nulled.errors?.map((error) => error.message)).toEqual(["Variable $show must not be null."]);
    expect((await ask({ query: show, variables: { show: true } })).data?.viewer?.login).toBe("maintainer");
    const states = "query($states: [PullRequestState!]!) { repository(owner: \"maintainer\", name: \"app\") { pullRequests(first: 1, states: $states) { totalCount } } }";
    const missingList = await ask({ query: states, variables: {} });
    expect(missingList.data).toBeUndefined();
    expect(missingList.errors?.map((error) => error.message)).toEqual(["Variable $states was not provided."]);
    expect((await ask({ query: states, variables: { states: ["OPEN"] } })).data?.repository?.pullRequests.totalCount).toBe(0);
    expect((await ask({ query: "query($show: Boolean = true) { viewer @include(if: $show) { login } }", variables: {} })).data?.viewer?.login).toBe("maintainer");
    const nullable = await ask({ query: "query($show: Boolean) { viewer @include(if: $show) { login } }", variables: {} });
    expect(nullable.errors).toBeUndefined();
    expect(nullable.data?.viewer).toBeUndefined();
  });
});
