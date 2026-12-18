// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { addMinor, parseNonNegativeMinor } from "../src/sponsors/amounts.ts";

describe("addMinor floor", () => {
  it("never writes a sponsor minor total below zero", () => {
    expect(addMinor("5", -10n)).toBe("0");
    expect(parseNonNegativeMinor(addMinor("5", -10n))).toBe(0n);
    expect(addMinor("5", 7n)).toBe("12");
    expect(addMinor("0", 0n)).toBe("0");
  });
});
