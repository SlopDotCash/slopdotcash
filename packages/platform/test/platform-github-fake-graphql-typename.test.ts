import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL __typename", () => {
  it('answers a selection or an argument on __typename with a validation error, not the type name (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900092, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (query: string) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify({ query }) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly __typename?: string; readonly kind?: string }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const selected = await ask("{ __typename { x } }");
    expect(selected.data).toBeUndefined();
    expect(selected.errors?.map((error) => error.message)).toEqual(["Selections can't be made on scalars (field '__typename' returns String! but has selections [...])"]);
    const argued = await ask("{ __typename(foo: 1) }");
    expect(argued.data).toBeUndefined();
    expect(argued.errors?.map((error) => error.message)).toEqual(["Field '__typename' doesn't accept argument 'foo'"]);
    const nested = await ask("{ viewer { __typename { x } } }");
    expect(nested.data).toBeUndefined();
    expect(nested.errors?.map((error) => error.message)).toEqual(["Selections can't be made on scalars (field '__typename' returns String! but has selections [...])"]);
    expect((await ask("{ __typename }")).data?.__typename).toBe("Query");
    expect((await ask("{ kind: __typename }")).data?.kind).toBe("Query");
    expect((await ask("{ __typename @skip(if: true) }")).data).toEqual({});
  });
});
