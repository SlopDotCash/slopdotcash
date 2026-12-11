// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { parseProgrammeMonths } from "../src/screens/public/sponsorProgrammeMonths.ts";

describe("sponsor programme months", () => {
  it("reads the whole numeric value of the months field, exponent notation included", () => {
    expect(parseProgrammeMonths("3")).toBe(3);
    expect(parseProgrammeMonths("10")).toBe(10);
    expect(parseProgrammeMonths("1e1")).toBe(10);
    expect(parseProgrammeMonths("2e1")).toBe(20);
    expect(parseProgrammeMonths("3.6e1")).toBe(36);
    expect(parseProgrammeMonths("12.0")).toBe(12);
  });

  it("refuses a duration that is not a whole 1-36 months", () => {
    expect(parseProgrammeMonths("12.9")).toBeUndefined();
    expect(parseProgrammeMonths("0")).toBeUndefined();
    expect(parseProgrammeMonths("37")).toBeUndefined();
    expect(parseProgrammeMonths("")).toBeUndefined();
    expect(parseProgrammeMonths("12abc")).toBeUndefined();
    expect(parseProgrammeMonths("0x10")).toBeUndefined();
  });
});
