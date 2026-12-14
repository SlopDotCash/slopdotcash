import { describe, expect, it } from "vitest";
import { planModel } from "../../conformance.ts";

const oracle = {
  initial: { n: 0 },
  enabled: (state: { n: number }) => state.n < 1,
  step: (state: { n: number }) => ({ n: state.n + 1 }),
  parseState: (raw: unknown) => raw as { n: number },
  parseEvent: (raw: unknown) => raw as { type: string },
};

describe("planModel simple strategy refusals", () => {
  it("plans the refusal when no event is accepted and refusals were asked for", () => {
    const plan = planModel({ ...oracle, enabled: () => false }, [{ type: "poke" }], "scalar", {
      strategy: "simple",
      includeRefusals: true,
    });
    expect(plan.paths).toHaveLength(1);
    expect(plan.paths[0]!.steps.map((step) => [step.event.type, step.allowed])).toEqual([["poke", false]]);
    expect(plan.coverage.transitions.refused).toEqual(["poke"]);
  });

  it("keeps an accepted simple path, and no path where refusals were not asked for", () => {
    const accepted = planModel(oracle, [{ type: "poke" }], "scalar", { strategy: "simple", includeRefusals: true });
    expect(accepted.paths[0]!.steps.map((step) => step.allowed)).toEqual([true, false]);
    const unasked = planModel({ ...oracle, enabled: () => false }, [{ type: "poke" }], "scalar", { strategy: "simple" });
    expect(unasked.paths).toEqual([]);
  });
});
