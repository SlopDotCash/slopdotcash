// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { addMinor, parseNonNegativeMinor } from "../src/sponsors/amounts.ts";

describe("sponsor minor accumulation", () => {
  it("accumulates ordinary amounts", () => {
    expect(addMinor("10", 3n)).toBe("13");
    expect(addMinor("10", -3n)).toBe("7");
  });

  it("floors at zero instead of naming a negative total", () => {
    expect(addMinor("5", -10n)).toBe("0");
    expect(parseNonNegativeMinor(addMinor("5", -10n))).toBe(0n);
  });
});
