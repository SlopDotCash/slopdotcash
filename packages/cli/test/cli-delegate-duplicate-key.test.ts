// spec/operations/localCommand.md, "Story: Reach a bounded result while keeping ownership of local processes"
import { describe, expect, test } from "vitest";
import { parseJsonOrUndefined } from "../src/commands/delegate.ts";

const citation = `spec/operations/localCommand.md, "Story: Reach a bounded result while keeping ownership of local processes"`;

describe("parseJsonOrUndefined", () => {
  test(`refuses delegated JSON naming one field twice (${citation})`, () => {
    expect(['{"error":"first","error":"second"}', '{"error":"first","err\\u006fr":"second"}', '{"a":{"error":"x","error":"y"}}', '{"error":"only"}', '{"a":{"error":"x"},"b":{"error":"y"}}'].map((text) => parseJsonOrUndefined(text))).toEqual([undefined, undefined, undefined, { error: "only" }, { a: { error: "x" }, b: { error: "y" } }]);
  });
});
