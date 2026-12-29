// spec/settlement/monthly.md, "Only a current owner, steward or repository administrator changes another recipient's amount"
import { describe, expect, it } from "vitest";
import { editableUnits, parsedGross } from "../src/screens/funding/awards/month.ts";

describe("award gross in base units when decimals are unknown", () => {
  it("parses the base units the editor itself displays, up to the u128 maximum", () => {
    const gross = "100000000000000000000";
    expect(parsedGross(editableUnits(gross, null), null)).toEqual({ kind: "Parsed", base: gross });
    const maximum = "340282366920938463463374607431768211455";
    expect(parsedGross(maximum, null)).toEqual({ kind: "Parsed", base: maximum });
  });

  it("still refuses amounts past the maximum, leading zeros, and non-numbers", () => {
    for (const text of ["340282366920938463463374607431768211456", "00123", "1.5", "-1", ""]) {
      expect(parsedGross(text, null).kind).toBe("Refused");
    }
    expect(parsedGross("0", null)).toEqual({ kind: "Parsed", base: "0" });
  });
});
