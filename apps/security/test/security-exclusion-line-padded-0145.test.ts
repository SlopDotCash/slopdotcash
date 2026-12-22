// spec/security/routineDecisions.md, "Two independent calls must agree before a close, and a plausible loss of funds closes nothing"
import { describe, expect, it } from "vitest";
import { exclusionLengths, ROUTINE_SEPARATE_RULES, routineClosingLines } from "../src/program/exclusions.ts";

describe("exclusion line recording spelling", () => {
  it("keeps a padded separate exclusion line separate like an ordinary one", () => {
    const separate = ROUTINE_SEPARATE_RULES[0] ?? "";
    expect(routineClosingLines([` ${separate} `, "A programme line"])).toEqual(["A programme line"]);
    expect(exclusionLengths({ excludedFindings: ["  a line  "] })).toEqual([6]);
  });

  it("still reads an ordinary exclusion line as before", () => {
    const separate = ROUTINE_SEPARATE_RULES[0] ?? "";
    expect(routineClosingLines([separate, "A programme line"])).toEqual(["A programme line"]);
    expect(exclusionLengths({ excludedFindings: ["a line"] })).toEqual([6]);
    expect(exclusionLengths(undefined)).toEqual([]);
  });
});
