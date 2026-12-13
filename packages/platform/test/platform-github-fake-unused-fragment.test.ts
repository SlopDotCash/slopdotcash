import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL unused fragments", () => {
  it('answers a fragment no operation spreads with an error, not executed data (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900087, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (query: string) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify({ query }) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly viewer?: { readonly login: string } }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const unused = await ask("query { viewer { login } } fragment Extra on Query { viewer { login } }");
    expect(unused.data).toBeUndefined();
    expect(unused.errors?.map((error) => error.message)).toEqual(["Fragment Extra was defined, but not used"]);
    const nested = await ask("query { viewer { login } } fragment Outer on Query { ...Inner } fragment Inner on Query { viewer { login } }");
    expect(nested.data).toBeUndefined();
    expect(nested.errors?.map((error) => error.message)).toEqual(["Fragment Outer was defined, but not used", "Fragment Inner was defined, but not used"]);
    expect((await ask("query { ...ViewerFields } fragment ViewerFields on Query { viewer { login } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("query { ...Outer } fragment Outer on Query { ...Inner } fragment Inner on Query { viewer { login } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("{ viewer { login } }")).data?.viewer?.login).toBe("maintainer");
  });
});
