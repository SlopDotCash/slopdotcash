// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { parseStableDisplayToMinor } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor programme amount entry", () => {
  it("accepts extra fraction digits that are only zeros", () => {
    expect(parseStableDisplayToMinor("1.1000000")).toBe("1100000");
    expect(parseStableDisplayToMinor("2.00000000")).toBe("2000000");
  });

  it("still refuses a non-zero digit past the sixth place, a zero amount, and reads an ordinary amount", () => {
    expect(parseStableDisplayToMinor("1.1000001")).toBeUndefined();
    expect(parseStableDisplayToMinor("0.0000000")).toBeUndefined();
    expect(parseStableDisplayToMinor("1.5")).toBe("1500000");
  });
});
