import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL extensions", () => {
  it('answers a non-object extensions with an error, not no extensions (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900096, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (body: Record<string, unknown>) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify(body) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly __typename?: string }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    for (const extensions of [123, true, "x", ["x"]]) {
      const refused = await ask({ query: "{ __typename }", extensions });
      expect(refused.data).toBeUndefined();
      expect(refused.errors?.map((error) => error.message)).toEqual(["An extensions attribute must be an object."]);
    }
    expect((await ask({ query: "{ __typename }" })).data?.__typename).toBe("Query");
    expect((await ask({ query: "{ __typename }", extensions: null })).data?.__typename).toBe("Query");
    expect((await ask({ query: "{ __typename }", extensions: { trace: true } })).data?.__typename).toBe("Query");
  });
});
