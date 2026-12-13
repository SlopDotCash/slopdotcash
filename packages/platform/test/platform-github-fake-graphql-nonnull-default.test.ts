import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL non-null variable default", () => {
  it('answers a default value on a non-null variable with a validation error, not the default (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900091, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (query: string) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify({ query }) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly viewer?: { readonly login: string } }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const scalar = await ask("query($count: Int! = 3) { viewer { login } }");
    expect(scalar.data).toBeUndefined();
    expect(scalar.errors?.map((error) => error.message)).toEqual(['Variable "$count" of type "Int!" must not have a default value (since type "Int!" is non-nullable).']);
    const list = await ask("query($counts: [Int]! = [3]) { viewer { login } }");
    expect(list.data).toBeUndefined();
    expect(list.errors?.map((error) => error.message)).toEqual(['Variable "$counts" of type "[Int]!" must not have a default value (since type "[Int]!" is non-nullable).']);
    expect((await ask("query($count: Int = 3) { viewer { login } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("query($counts: [Int!] = [3]) { viewer { login } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("query($count: Int!) { viewer { login } }")).data?.viewer?.login).toBe("maintainer");
  });
});
