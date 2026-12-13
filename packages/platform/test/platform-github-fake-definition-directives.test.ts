import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL definition directives", () => {
  it('answers a directive on an operation, fragment or variable definition with an error, not executed data (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900086, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (query: string, variables?: Record<string, unknown>) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify({ query, variables }) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly viewer?: { readonly login: string } }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    for (const [query, variables] of [
      ["query @skip(if: true) { viewer { login } }", undefined],
      ["query @foo { viewer { login } }", undefined],
      ["query { ...ViewerFields } fragment ViewerFields on Query @foo { viewer { login } }", undefined],
      ["query($show: Boolean! @foo) { viewer @include(if: $show) { login } }", { show: true }],
    ] as const) {
      const answer = await ask(query, variables);
      expect(answer.data).toBeUndefined();
      expect(answer.errors?.[0]?.message).toContain("may not be used on");
    }
    expect((await ask("query($show: Boolean!) { viewer @include(if: $show) { login } }", { show: true })).data?.viewer?.login).toBe("maintainer");
    expect((await ask("{ viewer { login } }")).data?.viewer?.login).toBe("maintainer");
  });
});
