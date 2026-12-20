import { describe, expect, it } from "vitest";
import { parseProgrammeMonths } from "../src/screens/public/sponsorProgrammeMonths.ts";

describe("a programme month count written as plain digits", () => {
  it("reads plain counts in range", () => {
    expect(parseProgrammeMonths("12")).toBe(12);
    expect(parseProgrammeMonths(" 6 ")).toBe(6);
    expect(parseProgrammeMonths("36")).toBe(36);
  });
  it("refuses other number spellings and out-of-range counts", () => {
    expect(parseProgrammeMonths("1e1")).toBeUndefined();
    expect(parseProgrammeMonths("+12")).toBeUndefined();
    expect(parseProgrammeMonths("12.")).toBeUndefined();
    expect(parseProgrammeMonths("12.0")).toBeUndefined();
    expect(parseProgrammeMonths("0")).toBeUndefined();
    expect(parseProgrammeMonths("37")).toBeUndefined();
  });
});
