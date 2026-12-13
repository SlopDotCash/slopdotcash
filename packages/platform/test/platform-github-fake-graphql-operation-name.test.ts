import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL operationName", () => {
  it('answers a non-string operationName with an error, not the sole operation (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900094, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (body: Record<string, unknown>) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify(body) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly __typename?: string }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    for (const operationName of [123, true, {}, ["Foo"]]) {
      const refused = await ask({ query: "{ __typename }", operationName });
      expect(refused.data).toBeUndefined();
      expect(refused.errors?.map((error) => error.message)).toEqual(["An operationName attribute must be a string."]);
    }
    expect((await ask({ query: "{ __typename }" })).data?.__typename).toBe("Query");
    expect((await ask({ query: "{ __typename }", operationName: null })).data?.__typename).toBe("Query");
    expect((await ask({ query: "query Foo { __typename } query Bar { __typename }", operationName: "Bar" })).data?.__typename).toBe("Query");
  });
});
