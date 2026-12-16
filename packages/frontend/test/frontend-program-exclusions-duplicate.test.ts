// spec/security/terms.md, "Exclusions are frozen with the terms and stay advice"
import { describe, expect, it } from "vitest";
import { ownerExclusionLines } from "../src/screens/security/program/ProgramExclusions.tsx";
describe("program exclusions duplicate", () => {
  it("blank, repeated and default program exclusions read once", () => {
    expect(ownerExclusionLines(["", "  No spam  ", "no spam", " Default line "], ["Default line"])).toEqual(["No spam"]);
  });
  it("distinct owner exclusions keep their reading", () => {
    expect(ownerExclusionLines(["No spam", "No bots"], ["Default line"])).toEqual(["No spam", "No bots"]);
  });
});
