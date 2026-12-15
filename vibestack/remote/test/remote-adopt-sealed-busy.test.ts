import { describe, expect, it } from "vitest";
import { isBoxFacts, isSealed } from "../adopt.ts";

const facts = { setup: "", provision: "", node: "22.0.0", specResults: 0, depot: "/d" };
describe("isSealed / isBoxFacts", () => {
  it("refuses a negative, fractional or NaN count", () => {
    expect(isSealed({ busy: -1, facts: null })).toBe(false);
    expect(isSealed({ busy: 0.5, facts: null })).toBe(false);
    expect(isSealed({ busy: Number.NaN, facts: null })).toBe(false);
    expect(isBoxFacts({ ...facts, specResults: -1 })).toBe(false);
    expect(isSealed({ busy: 0, facts })).toBe(true);
    expect(isSealed({ busy: 2, facts: null })).toBe(true);
  });
});
