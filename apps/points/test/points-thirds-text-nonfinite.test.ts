// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { thirdsText } from "../src/client/units/scoreUnits.ts";

describe("thirds text", () => {
  it("a non-finite points value reads as zero instead of hanging or printing a bare dot", () => {
    expect(thirdsText(Number.NaN)).toBe("0");
    expect(thirdsText(Number.POSITIVE_INFINITY)).toBe("0");
    expect(thirdsText(Number.NEGATIVE_INFINITY)).toBe("0");
  });

  it("fractional points read as zero instead of unparseable or lossy thirds text", () => {
    expect(thirdsText(0.5)).toBe("0");
    expect(thirdsText(15.5)).toBe("0");
  });

  it("finite points keep their thirds text", () => {
    expect(thirdsText(0)).toBe("0");
    expect(thirdsText(15)).toBe("1.5");
    expect(thirdsText(100)).toBe("10");
  });
});
