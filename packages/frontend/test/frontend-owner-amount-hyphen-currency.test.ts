// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
import { describe, expect, it } from "vitest";
import { withoutAmounts } from "../src/kernels/ownerText.ts";

describe("owner text amounts", () => {
  it(`a hyphenated amount still leaves an unfunded project's own text (spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount")`, () => {
    expect(withoutAmounts("Build rooms. A 5,000-dollar monthly pool awaits. Pick a task.", undefined)).toBe("Build rooms. Pick a task.");
    expect(withoutAmounts("Build rooms. Earn 10M-EPYH monthly. Pick a task.", "EPYH")).toBe("Build rooms. Pick a task.");
    expect(withoutAmounts("Fix issues #40 to #45 in 3 repositories. Uses $FLYAI.", "FLYAI")).toBe("Fix issues #40 to #45 in 3 repositories. Uses $FLYAI.");
    expect(withoutAmounts("A well-funded, month-long effort. Pick a task.", undefined)).toBe("A well-funded, month-long effort. Pick a task.");
  });
});
