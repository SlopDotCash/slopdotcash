import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL impossible fragment", () => {
  it('answers a fragment spread where its type can never occur with a validation error, not silently dropped selections (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900090, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (query: string) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify({ query }) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly viewer?: { readonly login: string } }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const named = await ask("query { ...Repo } fragment Repo on Repository { nameWithOwner }");
    expect(named.data).toBeUndefined();
    expect(named.errors?.map((error) => error.message)).toEqual(['Fragment "Repo" cannot be spread here as objects of type "Query" can never be of type "Repository".']);
    const inline = await ask("query { viewer { login } ... on User { login } }");
    expect(inline.data).toBeUndefined();
    expect(inline.errors?.map((error) => error.message)).toEqual(['Inline fragment cannot be spread here as objects of type "Query" can never be of type "User".']);
    const sibling = await ask("query { viewer { ... on Organization { login } } }");
    expect(sibling.data).toBeUndefined();
    expect(sibling.errors?.map((error) => error.message)).toEqual(['Inline fragment cannot be spread here as objects of type "User" can never be of type "Organization".']);
    expect((await ask("query { ...Root } fragment Root on Query { viewer { login } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("query { viewer { ... on User { login } } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("query { viewer { ... on Actor { login } } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("query { viewer { ... on Node { id } login } }")).data?.viewer?.login).toBe("maintainer");
  });
});
