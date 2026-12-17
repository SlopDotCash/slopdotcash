// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { registryProjectDigest } from "../src/owner/ownerInstructions.ts";

describe("registryProjectDigest whitespace", () => {
  it("reads a project id spelled with surrounding whitespace as the same project", () => {
    expect(registryProjectDigest("  demo-project\n")).toBe(registryProjectDigest("demo-project"));
    expect(registryProjectDigest("demo-project")).not.toBe(registryProjectDigest("other-project"));
  });
});
