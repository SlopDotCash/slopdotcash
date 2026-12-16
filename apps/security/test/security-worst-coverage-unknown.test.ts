import { describe, expect, it } from "vitest";
import { worstCoverage } from "../src/scanner/review/coverage.ts";
describe("worst coverage", () => {
  it("no states or an unknown state is missing coverage", () => {
    expect(worstCoverage([])).toBe("missing");
    expect(worstCoverage(["complete", "bogus" as never])).toBe("missing");
  });
  it("known states still rank worst last", () => {
    expect(worstCoverage(["complete", "partial"])).toBe("partial");
    expect(worstCoverage(["complete"])).toBe("complete");
    expect(worstCoverage(["partial", "missing"])).toBe("missing");
  });
});
