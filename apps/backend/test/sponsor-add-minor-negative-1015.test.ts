// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { addMinor, parseNonNegativeMinor, statusFromMinor } from "../src/sponsors/amounts.ts";

describe("sponsor minor totals", () => {
  it("never stores a negative total that reads back as zero", () => {
    expect(addMinor("5", -10n)).toBe("0");
    expect(parseNonNegativeMinor(addMinor("5", -10n))).toBe(0n);
    expect(addMinor("5", -3n)).toBe("2");
    expect(addMinor("5", 7n)).toBe("12");
  });

  it("treats an overdrawn available balance as exhausted", () => {
    expect(statusFromMinor("10", "0", "0", -1n)).toBe("completed");
    expect(statusFromMinor("0", "10", "0", -1n)).toBe("reallocated");
    expect(statusFromMinor("0", "0", "10", -1n)).toBe("refunded");
    expect(statusFromMinor("10", "0", "0", 1n)).toBe("active");
  });
});
