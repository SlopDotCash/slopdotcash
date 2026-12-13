import { describe, expect, it } from "vitest";
import { githubFake } from "../src/testing/github.ts";

describe("GitHub fake GraphQL duplicate fragments", () => {
  it('reports a fragment defined twice as an error instead of executing the last definition (spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error")', async () => {
    const fake = githubFake();
    fake.world.addUser({ id: 900015, login: "maintainer" });
    const ask = async (query: string) => {
      const response = await fake.fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { authorization: `Bearer ${fake.tokens.user("maintainer")}`, "content-type": "application/json" },
        body: JSON.stringify({ query }),
      });
      expect(response.status).toBe(200);
      return (await response.json()) as { readonly data?: unknown; readonly errors?: ReadonlyArray<{ readonly message: string }> };
    };
    const duplicated = await ask("query { ...A } fragment A on Query { rateLimit { limit } } fragment A on Query { viewer { login } }");
    expect(duplicated.errors?.[0]?.message).toContain('There can be only one fragment named "A"');
    expect(duplicated.data).toBeUndefined();
    const distinct = await ask("query { ...A ...B } fragment A on Query { rateLimit { limit } } fragment B on Query { viewer { login } }");
    expect(distinct.errors).toBeUndefined();
    expect(distinct.data).toBeDefined();
  });
});
