import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL unknown definition", () => {
  it('answers a definition that is not an operation or fragment, or a fragment named "on", with a parse error, not executed data (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900089, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (query: string, operationName?: string) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify({ query, ...(operationName === undefined ? {} : { operationName }) }) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly viewer?: { readonly login: string } }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const unknown = await ask("foo { viewer { login } } query Named { viewer { login } }", "Named");
    expect(unknown.data).toBeUndefined();
    expect(unknown.errors?.map((error) => error.message)).toEqual(['Parse error on "foo" (expected an operation or fragment definition) at [1, 1]']);
    const typeDefinition = await ask("type Foo { viewer: String } query Named { viewer { login } }", "Named");
    expect(typeDefinition.data).toBeUndefined();
    expect(typeDefinition.errors?.map((error) => error.message)).toEqual(['Parse error on "type" (expected an operation or fragment definition) at [1, 1]']);
    const fragmentOn = await ask("fragment on on Query { viewer { login } } query Named { viewer { login } }", "Named");
    expect(fragmentOn.data).toBeUndefined();
    expect(fragmentOn.errors?.map((error) => error.message)).toEqual(['Parse error on "on" (expected a fragment name) at [1, 10]']);
    expect((await ask("{ viewer { login } }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("fragment On on Query { viewer { login } } query { ...On }")).data?.viewer?.login).toBe("maintainer");
    expect((await ask("mutation M { viewer { login } } query Named { viewer { login } }", "Named")).data?.viewer?.login).toBe("maintainer");
    const mutation = await ask("mutation { viewer { login } }");
    expect(mutation.data).toBeUndefined();
    expect(mutation.errors?.map((error) => error.message)).toEqual(["The GitHub fake answers queries only, not mutation."]);
  });
});
