import { describe, expect, it } from "vitest";
import { isFullAwardSplit, splitKindOf } from "../src/program/manifest.ts";

describe("security split basis-points spelling reading", () => {
  it("reads basis points recorded as integer strings as that split", () => {
    expect(splitKindOf({ researcherBasisPoints: 10000, slopBasisPoints: 0 })).toBe("FullAward");
    expect(splitKindOf({ researcherBasisPoints: "10000", slopBasisPoints: "0" })).toBe("FullAward");
    expect(isFullAwardSplit({ researcherBasisPoints: " 10000 ", slopBasisPoints: " 0 " })).toBe(true);
    expect(splitKindOf({ researcherBasisPoints: "7500", slopBasisPoints: "2500" })).toBe("StandardSplit");
    expect(splitKindOf({ researcherBasisPoints: "10000.0", slopBasisPoints: "0" })).toBe("StandardSplit");
    expect(splitKindOf({ researcherBasisPoints: "full", slopBasisPoints: 0 })).toBe("StandardSplit");
    expect(splitKindOf(undefined)).toBe("StandardSplit");
  });
});
