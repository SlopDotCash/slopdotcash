import { describe, expect, it } from "vitest";
import { planModel, type Oracle } from "../../conformance.ts";

type Event = { type: string };
const oracle: Oracle<number, Event> = {
  initial: 0,
  enabled: (state, event) => (state === 0 && event.type === "a") || (state === 1 && event.type === "b"),
  step: (state) => state + 1,
  parseState: (raw) => (typeof raw === "number" ? raw : undefined),
  parseEvent: (raw) => (raw && typeof raw === "object" && "type" in raw ? (raw as Event) : undefined),
};
const events: Event[] = [{ type: "a" }, { type: "b" }];

describe("planModel maxDepth", () => {
  it("does not emit a transition path one step past maxDepth", () => {
    const plan = planModel(oracle, events, "scalar", { maxDepth: 1, stateKey: String, includeRefusals: false });
    expect(plan.paths.map((path) => path.events.map((event) => event.type))).toEqual([["a"]]);
    expect(plan.coverage.transitions.accepted).toEqual(["a"]);
    expect(plan.prefixForTransition.has("b")).toBe(false);
  });

  it("still covers the second transition when maxDepth allows it", () => {
    const plan = planModel(oracle, events, "scalar", { maxDepth: 2, stateKey: String, includeRefusals: false });
    expect(plan.paths.map((path) => path.events.map((event) => event.type))).toContainEqual(["a", "b"]);
    expect(plan.coverage.transitions.accepted).toEqual(["a", "b"]);
  });
});
