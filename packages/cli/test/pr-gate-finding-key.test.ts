import { describe, expect, it } from "vitest";
import { findingKey } from "../src/commands/prGate.ts";

describe("pr-gate finding key", () => {
  it("distinguishes different findings in the same file", () => {
    expect(findingKey("a.test.ts", ": test one")).not.toBe(findingKey("a.test.ts", ": test two"));
    expect(findingKey("a.test.ts", ": test one")).toBe(findingKey("a.test.ts", ": test one"));
  });
});
