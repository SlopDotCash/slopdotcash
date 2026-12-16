import { describe, expect, it } from "vitest";
import { graphql } from "../src/testing/github/graphql.ts";
describe("graphql string escape", () => {
  it("an invalid string escape is a parse error, not a throw", () => {
    const ctx = {} as never;
    const bad = graphql({ query: '{ search(query: "\\q", type: ISSUE, first: 1) { issueCount } }' }, ctx);
    expect(bad.errors?.[0]?.message).toContain("Parse error");
    expect(graphql({ query: "{ __typename }" }, ctx).data).toEqual({ __typename: "Query" });
  });
});
