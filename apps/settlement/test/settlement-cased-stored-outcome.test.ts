import { describe, expect, it } from "vitest";
import { countsTowardTotals, modelOutcome, storedOutcome } from "../src/referrals/judge.ts";
describe("cased stored outcome", () => {
  it("a cased stored outcome still names its outcome", () => {
    expect(modelOutcome(" Accrued " as never)).toBe("Accrued");
    expect(countsTowardTotals("PROJECT_CAP" as never)).toBe(true);
    expect(storedOutcome(" held " as never)).toBe("held");
    expect(modelOutcome("held")).toBe("Held");
    expect(countsTowardTotals("held")).toBe(false);
  });
});
