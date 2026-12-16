import { describe, expect, it } from "vitest";
import { currentStepOf } from "../src/components/Stepper.tsx";
describe("current step", () => {
  it("an impossible current step marks no step done", () => {
    expect(currentStepOf(1.5, 3)).toBeUndefined();
    expect(currentStepOf(Number.NaN, 3)).toBeUndefined();
    expect(currentStepOf(9, 3)).toBeUndefined();
    expect(currentStepOf(-1, 3)).toBeUndefined();
  });
  it("ordinary steps keep their place", () => {
    expect(currentStepOf(1, 3)).toBe(1);
    expect(currentStepOf(3, 3)).toBe(3);
    expect(currentStepOf(undefined, 3)).toBeUndefined();
  });
});
