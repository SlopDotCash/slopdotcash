// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { hasTrajectorySemantics } from "../src/artifacts/policy.ts";
describe("trajectory cycle", () => {
  it("a self-containing record reads without throwing", () => {
    const cyclic: Record<string, unknown> = { provider: "acme" };
    cyclic.self = cyclic;
    expect(hasTrajectorySemantics(cyclic)).toBe(false);
    const nested: Record<string, unknown> = {};
    nested.model = nested;
    expect(hasTrajectorySemantics(nested)).toBe(false);
  });
  it("a real trajectory still reads", () => {
    expect(hasTrajectorySemantics({ provider: "acme", model: "model-x", input: "a substantive prompt", output: "a substantive answer" })).toBe(true);
  });
});
