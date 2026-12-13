import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL lone anonymous operation", () => {
  it('answers an anonymous operation beside another operation with an error, not executed data (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900088, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (query: string, operationName?: string) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify({ query, ...(operationName === undefined ? {} : { operationName }) }) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly viewer?: { readonly login: string } }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const shorthand = await ask("{ viewer { login } } query Named { viewer { login } }", "Named");
    expect(shorthand.data).toBeUndefined();
    expect(shorthand.errors?.map((error) => error.message)).toEqual(["This anonymous operation must be the only defined operation."]);
    const unnamed = await ask("query { viewer { login } } query Named { viewer { login } }", "Named");
    expect(unnamed.data).toBeUndefined();
    expect(unnamed.errors?.map((error) => error.message)).toEqual(["This anonymous operation must be the only defined operation."]);
    const twoAnonymous = await ask("{ viewer { login } } query { viewer { login } }");
    expect(twoAnonymous.data).toBeUndefined();
    expect(twoAnonymous.errors?.map((error) => error.message)).toEqual([
      "This anonymous operation must be the only defined operation.",
      "This anonymous operation must be the only defined operation.",
    ]);
    expect((await ask("{ viewer { login } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("query { viewer { login } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("query First { viewer { login } } query Second { viewer { login } }", "Second")).data?.viewer?.login).toBe("maintainer");
  });
});
