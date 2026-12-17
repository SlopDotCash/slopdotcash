// spec/security/terms.md, "Exclusions are frozen with the terms and stay advice"
import { assert, describe, it } from "@effect/vitest";
import { exclusionLengths } from "../src/program/exclusions.ts";

describe("exclusionLengths", () => {
  it("counts characters, not UTF-16 units", () => {
    assert.deepStrictEqual(exclusionLengths({ excludedFindings: ["\u{1f512}".repeat(151), "abc"] }), [151, 3]);
  });
});
