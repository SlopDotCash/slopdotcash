import { describe, expect, it } from "vitest";
import { decimal } from "../src/notify/mime.ts";
describe("mime decimal attempt", () => {
  it("an impossible attempt reads as zero", () => {
    expect(decimal(1.5)).toBe("0");
    expect(decimal(Number.NaN)).toBe("0");
    expect(decimal(Number.POSITIVE_INFINITY)).toBe("0");
    expect(decimal(-2)).toBe("0");
  });
  it("a whole attempt keeps its digits", () => {
    expect(decimal(0)).toBe("0");
    expect(decimal(42)).toBe("42");
  });
});
