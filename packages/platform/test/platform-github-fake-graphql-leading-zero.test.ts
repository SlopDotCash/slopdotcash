import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

const api = "https://api.github.com";

describe("GitHub fake GraphQL number literals", () => {
  it('answers a leading-zero number with a parse error, not the number (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900093, login: "maintainer" });
    const headers = { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" };
    const ask = async (query: string) => {
      const answer = await fake.fetch(`${api}/graphql`, { method: "POST", headers, body: JSON.stringify({ query }) });
      expect(answer.status).toBe(200);
      return (await answer.json()) as { readonly data?: { readonly search?: { readonly issueCount?: number } }; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    for (const literal of ["01", "00", "-01", "01.5"]) {
      const refused = await ask(`{ search(first: ${literal}, type: ISSUE, query: "") { issueCount } }`);
      expect(refused.data).toBeUndefined();
      expect(refused.errors?.map((error) => error.message)).toEqual([`Parse error on "${literal}" at [1, 17]`]);
    }
    const defaulted = await ask('query($n: Int = 01) { search(first: $n, type: ISSUE, query: "") { issueCount } }');
    expect(defaulted.data).toBeUndefined();
    expect(defaulted.errors?.map((error) => error.message)).toEqual(['Parse error on "01" at [1, 17]']);
    for (const literal of ["0", "1", "10"]) {
      expect((await ask(`{ search(first: ${literal}, type: ISSUE, query: "") { issueCount } }`)).data?.search?.issueCount).toBe(0);
    }
  });
});
