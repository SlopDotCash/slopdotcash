// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, test } from "vitest";
import { parseProgrammeMonths } from "../src/screens/public/sponsorProgrammeMonths.ts";

describe("parseProgrammeMonths", () => {
  test("a whole number of months from one to thirty six reads as itself", () => {
    expect(parseProgrammeMonths("1")).toBe(1);
    expect(parseProgrammeMonths(" 12 ")).toBe(12);
    expect(parseProgrammeMonths("36")).toBe(36);
  });

  test("a decimal, exponent, signed or zero-padded spelling names no programme length", () => {
    for (const raw of ["3.0", "3.", "1e1", "+3", "03", "0", "37", "-3", ""]) {
      expect(parseProgrammeMonths(raw)).toBeUndefined();
    }
  });
});
