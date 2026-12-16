import { describe, expect, it } from "vitest";
import { matchAssertionToTestName } from "../runners.ts";

describe("matchAssertionToTestName", () => {
  it("matches a parameterized title to its base test name", () => {
    const assertion = { title: "adds numbers [case 1]", fullName: "suite::adds numbers [case 1]", status: "passed" } as never;
    expect(matchAssertionToTestName(assertion, "adds numbers")).toBe(true);
    const paren = { title: "adds numbers (1)", fullName: "adds numbers (1)", status: "passed" } as never;
    expect(matchAssertionToTestName(paren, "adds numbers")).toBe(true);
    expect(matchAssertionToTestName(assertion, "subtracts numbers")).toBe(false);
  });
});
