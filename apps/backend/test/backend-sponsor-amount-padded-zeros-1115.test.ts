// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { availableMinor, parseNonNegativeMinor, parsePositiveMinor } from "../src/sponsors/amounts.ts";

describe("sponsor amount spelling reading", () => {
  it("reads padded or zero-prefixed minor amounts as their value", () => {
    expect(parsePositiveMinor("100")).toBe(100n);
    expect(parsePositiveMinor(" 0100 ")).toBe(100n);
    expect(parsePositiveMinor("0")).toBeUndefined();
    expect(parsePositiveMinor("1.5")).toBeUndefined();
    expect(parseNonNegativeMinor(" 010 ")).toBe(10n);
    expect(parseNonNegativeMinor("00")).toBe(0n);
    expect(parseNonNegativeMinor("x")).toBe(0n);
    expect(availableMinor(" 0100 ", "040", "0", "0")).toBe(60n);
  });
});
