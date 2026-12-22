// spec/frontend/navigation.md, "Administration sections and project selection are parameters of the one Administration page"
import { describe, expect, it } from "vitest";
import { chainOf } from "../src/screens/admin/projects.ts";

describe("chain recording spelling", () => {
  it("recognises a padded or capitalised chain the same as an ordinary one", () => {
    expect(chainOf(" Base ")).toBe(chainOf("base"));
    expect(chainOf("SOLANA")).toBe("solana");
  });

  it("still recognises no chain for a network that is not a chain", () => {
    expect(chainOf(" bitcoin ")).toBeUndefined();
  });
});
