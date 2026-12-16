import { describe, expect, it } from "vitest";
import { planModel } from "../../conformance.ts";

const oracle = {
  initial: { n: 0 },
  enabled: () => true,
  step: (state: { n: number }) => ({ n: state.n + 1 }),
  parseState: (raw: unknown) => raw as { n: number },
  parseEvent: (raw: unknown) => raw as { type: string },
};

describe("planModel maxDepth", () => {
  it("emits no paths at maxDepth 0", () => {
    const plan = planModel(oracle, [{ type: "inc" }], "scalar", { maxDepth: 0 });
    expect(plan.paths).toEqual([]);
    expect(plan.prefixForTransition.size).toBe(0);
    expect(plan.coverage.transitions.accepted).toEqual([]);
    expect(plan.coverage.transitions.uncovered).toEqual(["inc"]);
    expect(plan.coverage.truncated).toBe(true);
  });
  it("still emits the one-step path at maxDepth 1", () => {
    const plan = planModel(oracle, [{ type: "inc" }], "scalar", { maxDepth: 1 });
    expect(plan.paths.some((path) => path.length === 1)).toBe(true);
    expect(plan.coverage.transitions.accepted).toContain("inc");
  });
});
