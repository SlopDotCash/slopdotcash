import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

describe("GitHub fake GraphQL operation names", () => {
  it('reports a duplicated operation name and a non-lone anonymous operation as errors instead of executing one of them (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900016, login: "maintainer" });
    const ask = async (query: string, operationName?: string) => {
      const response = await fake.fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" },
        body: JSON.stringify({ query, operationName }),
      });
      expect(response.status).toBe(200);
      return (await response.json()) as { readonly data?: unknown; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const duplicated = await ask("query A { viewer { login } } query A { rateLimit { limit } }", "A");
    expect(duplicated.errors?.[0]?.message).toContain('There can be only one operation named "A"');
    expect(duplicated.data).toBeUndefined();
    const anonymous = await ask("{ viewer { login } } query B { rateLimit { limit } }", "B");
    expect(anonymous.errors?.[0]?.message).toContain("This anonymous operation must be the only defined operation");
    expect(anonymous.data).toBeUndefined();
    const distinct = await ask("query A { viewer { login } } query B { rateLimit { limit } }", "B");
    expect(distinct.errors).toBeUndefined();
    expect(distinct.data).toBeDefined();
    const lone = await ask("{ viewer { login } }");
    expect(lone.errors).toBeUndefined();
    expect(lone.data).toBeDefined();
  });
});
