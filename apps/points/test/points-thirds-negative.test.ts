// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { describe, expect, it } from "vitest";
import { thirdsText } from "../src/client/units/scoreUnits.ts";

describe("thirdsText negative", () => {
  it("never renders a negative score as a positive-looking amount", () => {
    expect(thirdsText(-15)).toBe("0");
    expect(thirdsText(-5)).toBe("0");
    expect(thirdsText(15)).toBe("1.5");
    expect(thirdsText(0)).toBe("0");
  });
});
