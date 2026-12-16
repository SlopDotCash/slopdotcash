// spec/contributor/evaluationRun.md, "The proving-ground page counts each project's evaluation pull requests as merged, rejected or open"
import { describe, expect, it } from "vitest";
import { metricCount } from "../src/screens/public/ProvingGroundPage.tsx";
describe("proving metric count", () => {
  it("an impossible evaluation count reads as unavailable", () => {
    expect(metricCount(-1, true, true)).toBe("Unavailable");
    expect(metricCount(1.5, true, false)).toBe("Unavailable");
    expect(metricCount(Number.NaN, true, false)).toBe("Unavailable");
  });
  it("whole counts keep their reading", () => {
    expect(metricCount(0, true, false)).toBe(0);
    expect(metricCount(12, true, true)).toBe("12+");
    expect(metricCount(12, false, false)).toBe("Unavailable");
  });
});
