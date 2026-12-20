import { describe, expect, it } from "vitest";
import { isReadOnlyGraphQLQuery } from "../src/github/client.vibe";

describe("read-only GraphQL query names", () => {
  it("treats mutation and subscription used as names as reads", () => {
    expect(isReadOnlyGraphQLQuery("query mutation { viewer { login } }")).toBe(true);
    expect(isReadOnlyGraphQLQuery("query subscription { viewer { login } }")).toBe(true);
    expect(isReadOnlyGraphQLQuery("query { viewer { ...mutation } } fragment mutation on User { login }")).toBe(true);
    expect(isReadOnlyGraphQLQuery("query @mutation { viewer { login } }")).toBe(true);
    expect(isReadOnlyGraphQLQuery("query { viewer { login } }")).toBe(true);
    expect(isReadOnlyGraphQLQuery("query ($x: Int) { viewer { login } }")).toBe(true);
  });

  it("still refuses a real mutation or subscription operation", () => {
    expect(isReadOnlyGraphQLQuery("mutation { addComment(input: {}) { clientMutationId } }")).toBe(false);
    expect(isReadOnlyGraphQLQuery("mutation M { addComment(input: {}) { clientMutationId } }")).toBe(false);
    expect(isReadOnlyGraphQLQuery("query Q { viewer { login } } mutation M { addComment(input: {}) { clientMutationId } }")).toBe(false);
  });
});
