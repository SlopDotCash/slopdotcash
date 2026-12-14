// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { parseStableDisplayToMinor } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor programme amount entry", () => {
  it("parses no sponsor amount past the minor-unit ceiling", () => {
    expect(parseStableDisplayToMinor("340282366920938463463374607431768.211456")).toBeUndefined();
    expect(parseStableDisplayToMinor("999999999999999999999999999999999999999999")).toBeUndefined();
    expect(parseStableDisplayToMinor("340282366920938463463374607431768.211455")).toBe("340282366920938463463374607431768211455");
    expect(parseStableDisplayToMinor("12.5")).toBe("12500000");
  });
});
