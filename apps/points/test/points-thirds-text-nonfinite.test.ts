import { describe, expect, it } from "vitest";
import { thirdsText } from "../src/client/units/scoreUnits.ts";

describe("thirdsText unusable points", () => {
  it("never hangs or prints a bare decimal point", () => {
    expect(thirdsText(Number.POSITIVE_INFINITY)).toBe("0");
    expect(thirdsText(Number.NaN)).toBe("0");
    expect(thirdsText(15.5)).toBe("0");
    expect(thirdsText(-10)).toBe("0");
    expect(thirdsText(0)).toBe("0");
    expect(thirdsText(15)).toBe("1.5");
    expect(thirdsText(20)).toBe("2");
  });
});
